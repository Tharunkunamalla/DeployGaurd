const { createHmac, createHash, timingSafeEqual, randomUUID } = require('node:crypto')
const { z } = require('zod')
const express = require('express')
const mongoose = require('mongoose')
const { Project } = require('./models/accounts')
const { Deployment, Notification } = require('./models/events')
const { fail, required, owned, scope, page } = require('./http')

const label = z.string().min(1).max(255)
const sha = z.string().regex(/^[a-f0-9]{40,64}$/i)
const url = z.url().regex(/^https:\/\/github\.com\//)
const moment = z.iso.datetime({ offset: true }).transform((s) => new Date(s))
const number = z.number().int().positive()
const workflow = z.object({
  action: z.enum(['requested', 'in_progress', 'completed']),
  workflow_run: z.object({
    id: number,
    name: label,
    head_sha: sha,
    head_branch: label.nullable(),
    status: label.max(50),
    conclusion: label.max(50).nullable(),
    updated_at: moment,
    html_url: url,
    head_commit: z.object({ message: z.string() }).nullish(),
  }),
})
const release = z.object({
  action: z.literal('created'),
  deployment: z.object({ id: number, sha, ref: label, environment: label }),
  deployment_status: z.object({
    id: number,
    state: label.max(50),
    created_at: moment,
    environment: label.nullish(),
    log_url: z.string().nullish(),
    target_url: z.string().nullish(),
  }),
})

function normalize(body, project) {
  // Event and delivery headers are not covered by GitHub's signature.
  if (body.workflow_run) {
    const { action, workflow_run: r } = workflow.parse(body)
    if ((action === 'completed') !== (r.status === 'completed')) fail(400, 'Invalid workflow state')
    const isDeployment = project.deployWorkflow === r.name
    return {
      event: 'workflow_run',
      eventKey: 'run:' + r.id + ':' + r.updated_at.toISOString() + ':' + action,
      workflowName: r.name,
      workflowRunId: String(r.id),
      workflowUrl: r.html_url,
      commitSha: r.head_sha,
      branch: r.head_branch,
      commitMessage: r.head_commit?.message.slice(0, 2000),
      status: r.status,
      conclusion: r.conclusion,
      eventAt: r.updated_at,
      isDeployment,
      environment: isDeployment ? project.environment : undefined,
      deployedAt:
        isDeployment && action === 'completed' && r.conclusion === 'success'
          ? r.updated_at
          : undefined,
    }
  }
  const { deployment: d, deployment_status: s } = release.parse(body)
  const env = s.environment || d.environment
  const link = [s.log_url, s.target_url].find((value) => url.safeParse(value).success)
  return {
    event: 'deployment_status',
    eventKey: 'status:' + s.id,
    commitSha: d.sha,
    branch: d.ref,
    workflowUrl: link,
    environment: env,
    isDeployment: true,
    status: s.state,
    conclusion: s.state,
    eventAt: s.created_at,
    deployedAt: s.state === 'success' ? s.created_at : undefined,
  }
}

function keyFor(secret, id) {
  return createHmac('sha256', secret)
    .update('deployguard/github/' + id)
    .digest('hex')
}
function signed(raw, signature, key) {
  if (!/^sha256=[a-f0-9]{64}$/.test(signature || '')) return false
  return timingSafeEqual(
    createHmac('sha256', key).update(raw).digest(),
    Buffer.from(signature.slice(7), 'hex'),
  )
}

function webhook(api, secret) {
  api.post(
    '/webhooks/github/:integrationId',
    express.raw({ type: 'application/json', limit: '2mb', inflate: false }),
    async (req, res) => {
      const integrationId = z.uuid().parse(req.params.integrationId)
      if (
        !Buffer.isBuffer(req.body) ||
        !signed(req.body, req.get('X-Hub-Signature-256'), keyFor(secret, integrationId))
      )
        fail(403, 'Invalid webhook signature')
      const project = required(await Project.findOne({ integrationId }))
      let body
      try {
        body = JSON.parse(req.body.toString())
      } catch {
        fail(400, 'Invalid payload')
      }
      const repo = z.string().parse(body?.repository?.full_name).toLowerCase()
      if (repo !== project.repository) fail(403, 'Repository mismatch')
      const event = req.get('X-GitHub-Event')
      if (event === 'ping') return res.json({ data: { accepted: true } })
      const deliveryId = z.uuid().parse(req.get('X-GitHub-Delivery'))
      const data = normalize(body, project)
      if (data.event !== event) fail(400, 'Event mismatch')
      const age = Date.now() - data.eventAt.getTime()
      if (age > 86400000 || age < -300000) fail(400, 'Invalid event timestamp')
      const { ownerId, _id: projectId } = project
      const fingerprint = createHash('sha256').update(req.body).digest('hex')
      const duplicate = {
        projectId,
        $or: [{ deliveryId }, { fingerprint }, { eventKey: data.eventKey }],
      }
      try {
        await mongoose.connection.transaction(async (session) => {
          required(
            await Project.findOneAndUpdate(
              { _id: projectId, integrationId, repository: repo },
              { $inc: { __v: 1 } },
              { session },
            ),
          )
          const record = await new Deployment({
            ...data,
            ownerId,
            projectId,
            repository: repo,
            deliveryId,
            fingerprint,
          }).save({ session })
          if (data.isDeployment && ['error', 'failure', 'timed_out'].includes(data.conclusion)) {
            await new Notification({
              ownerId,
              projectId,
              type: 'deployment',
              title: 'Deployment failed',
              message:
                repo +
                ' · ' +
                data.commitSha.slice(0, 7) +
                ' · ' +
                data.conclusion +
                '. Check the failed step in GitHub Actions.',
              eventKey: 'deployment:' + record.id,
            }).save({ session })
          }
        })
      } catch (error) {
        if (error.code !== 11000 || !(await Deployment.exists(duplicate))) throw error
        return res.json({ data: { duplicate: true } })
      }
      res.status(201).json({ data: { accepted: true } })
    },
  )
}

function routes(api, secret) {
  api.post('/projects/:id/integration', async (req, res) => {
    const project = required(await Project.findOne(owned(req)))
    if (!project.repository) fail(400, 'Add a repository first')
    const integrationId = randomUUID()
    required(
      await Project.findOneAndUpdate(
        { ...owned(req), repository: project.repository },
        { integrationId },
      ),
    )
    res.status(201).json({ data: { integrationId, secret: keyFor(secret, integrationId) } })
  })
  api.get('/deployments', async (req, res) =>
    res.json(await page(req, Deployment, scope(req), 'eventAt')),
  )
  api.get('/deployments/:id', async (req, res) =>
    res.json({ data: required(await Deployment.findOne(owned(req))) }),
  )
}
module.exports = { routes, webhook, signed }
