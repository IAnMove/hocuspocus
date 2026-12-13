// Pinokio view of app/runtime/install_catalog.json: the one list of optional
// components. Install (choice dialog), Install/Update (runtime_setup.js) and the
// Advanced menu are all generated from it; add a component there, not here.
// The web UI and the server read the same file (app/services/install_catalog.py).
const runtime = require('./runtime_install')
const data = require('./app/runtime/install_catalog.json')

const components = data.components.map(component => ({
  ...component,
  env: runtime.catalog.engines[component.engine].env,
}))

// Choices travel between scripts as a comma-separated string, e.g. "sam,rigging".
const wanted = id => `(',' + (args.extras || '') + ',').includes(',${id},')`

// The same probe that validates setup produces these fields from the catalog.
// An empty selection never promotes a lightweight install, even on NVIDIA.
function chooseSteps() {
  const gate = {when: '{{local.runtime.choices.length > 0}}'}
  return [
    {...gate, method: 'input', params: {
      title: 'Choose what to install',
      confirm: 'Install',
      description: '<b>Studio, comics, editors and external APIs are always installed.</b> ' +
        'Leave everything unchecked to keep the lightest setup or retain your existing features. ' +
        "{{local.runtime.engines.wangp.supported ? 'Local image, video and audio share WanGP (~11 GiB once, plus model weights). 3D runs independently. ' : ''}}" +
        'Free space: {{local.runtime.diskFreeGiB}} GiB. RAM: {{Math.round(os.totalmem() / 1073741824)}} GiB. ' +
        "VRAM: {{local.runtime.gpuMemoryMiB ? Math.round(local.runtime.gpuMemoryMiB / 1024) + ' GiB' : 'unverified'}}. " +
        '{{local.runtime.engines.wangp.warning || ""}} {{(local.runtime.unavailable || []).join(" ")}}',
      form: '{{local.runtime.choices}}',
    }},
    {...gate, method: 'local.set', params: {
      extras: '{{local.runtime.choices.filter(field => input && input[field.key] === true).map(field => field.key).join(",")}}',
    }},
  ]
}

// Install or refresh each optional component inside runtime_setup.js: a fresh
// Install adds the ones the user ticked, Update only refreshes those already present.
function setupSteps() {
  return components.flatMap(component => runtime.call(component.script).map(step => ({
    ...step,
    when: `{{local.runtime.engines.${component.engine}.supported && ` +
      (component.requiresWanGP ? "local.runtime.selection.main === 'wangp' && " : "") +
      `((args.update && exists('${component.env}')) || ${wanted(component.id)})` +
      `${step.when ? ' && (' + step.when.slice(2, -2) + ')' : ''}}}`,
  })))
}

// Advanced menu entries. `gate: "always"` stays visible on every computer; the
// rest need a platform the engine supports (see filterUnsupported in pinokio.js).
function menuItems(info, gate) {
  return components.filter(component => component.menu.gate === gate).map(component => ({
    icon: component.menu.icon,
    text: `${info.exists(component.env) ? 'Update' : 'Install'} ${component.title}`,
    href: component.script,
  }))
}

// href -> engine for the entries that hide on unsupported hardware.
const gatedEngines = Object.fromEntries(
  components.filter(component => component.menu.gate !== 'always').map(component => [component.script, component.engine]))

module.exports = {data, components, chooseSteps, setupSteps, menuItems, gatedEngines}
