// Loaded after git pull too, so Update executes the new revision's recipes.
const runtime = require('./runtime_install')
const components = require('./install_components')

// Guard the child and its failure handler with the same stable condition.
const only = (condition, steps) => steps.map(step => ({
  ...step, when: '{{' + condition + (step.when ? ' && (' + step.when.slice(2, -2) + ')' : '') + '}}',
}))

module.exports = {
  run: [
    ...runtime.call('ui_build.js'),
    ...runtime.preflight(null, true),
    ...only("local.runtime.selection.main === 'core'", runtime.installEngines(['core'])),
    ...only("local.runtime.selection.main === 'wangp'", runtime.call('wangp_install.js', {
      audio: "{{local.runtime.selection.modes.includes('audio')}}",
      login: "{{!args.update && !local.runtime.engines.wangp.installed}}",
    })),
    {method: 'shell.run', params: {message: runtime.guarded('python scripts/runtime_probe.py --commit')}},
    ...only("((args.update && exists('app/.runtime/speech')) || (',' + (args.extras || '') + ',').includes(',speech,'))",
      runtime.call('speech_install.js')),
    ...components.setupSteps(),
    {method: 'log', params: {
      raw: '{{"HocusPocus runtime recipes checked.\\r\\n" + local.runtime.summary.join("\\r\\n")}}',
    }},
    {method: 'script.return', params: {success: true}},
  ],
}
