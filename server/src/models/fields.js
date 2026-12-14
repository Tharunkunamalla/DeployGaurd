const { Schema, model } = require('mongoose')

const text = (maxlength, required = true) => ({ type: String, trim: true, maxlength, required })
const choice = (values, initial) => ({
  type: String,
  enum: values,
  required: true,
  default: initial,
})
const ref = (name, required = true) => ({
  type: Schema.Types.ObjectId,
  ref: name,
  required,
  immutable: true,
})
const integer = (min, max, initial) => ({
  type: Number,
  min,
  max,
  required: true,
  default: initial,
  validate: Number.isSafeInteger,
})
const environment = choice(['Development', 'Staging', 'Production'], 'Production')
const projectScope = { ownerId: ref('User'), projectId: ref('Project') }
const monitorScope = { ...projectScope, monitorId: ref('Monitor') }
const options = { timestamps: true, strict: 'throw' }

module.exports = {
  Schema,
  model,
  text,
  choice,
  ref,
  integer,
  environment,
  projectScope,
  monitorScope,
  options,
}
