const express = require('express')
const { timingSafeEqual } = require('node:crypto')
const app = express()
let healthy = true

app.get('/health', (req, res) => res.sendStatus(200))
app.get('/error', (req, res) => res.sendStatus(500))
app.get('/slow', (req, res) => setTimeout(() => res.sendStatus(200), 2500))
app.get('/unavailable', (req, res) => res.sendStatus(503))
app.get('/rate-limited', (req, res) => res.sendStatus(429))
app.get('/service', (req, res) => res.sendStatus(healthy ? 200 : 503))
app.post('/state/:state', (req, res) => {
  const secret = process.env.DEMO_TOKEN
  const token = Buffer.from(req.get('Authorization') || '')
  const expected = Buffer.from('Bearer ' + secret)
  if (
    !secret ||
    secret.length < 32 ||
    token.length !== expected.length ||
    !timingSafeEqual(token, expected)
  )
    return res.sendStatus(403)
  if (!['up', 'down'].includes(req.params.state)) return res.sendStatus(400)
  healthy = req.params.state === 'up'
  res.sendStatus(204)
})

if (require.main === module) app.listen(Number(process.env.PORT || 4100))
module.exports = app
