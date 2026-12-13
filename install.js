// Install and Update share the same platform recipes and dependency checks.
const runtime = require("./runtime_install")
const components = require("./install_components")
module.exports = {
  run: [
    // A first install is unfinished until the last step. Not written once app/env exists, so a failed
    // "add extras" run on a working install can never hide it (pinokio.js reads this marker).
    {when: "{{!exists('app/env')}}", method: "fs.write", params: {
      path: "app/.install.incomplete",
      text: "The first install did not finish. Run Install again.",
    }},
    ...runtime.preflight(),
    ...components.chooseSteps(),
    ...runtime.call("runtime_setup.js", {update: false, extras: "{{local.extras || ''}}"}),
    // runtime.call stops the script when the setup did not succeed, so this runs only after a full install.
    {when: "{{exists('app/.install.incomplete')}}", method: "fs.rm", params: {path: "app/.install.incomplete"}},
    {method: "input", params: {
      title: "Installation completed",
      description: "Click Start to open the studio. Configure providers in Settings. Use Add features in Pinokio to extend this installation, or Settings > Installation for optional engines."
    }}
  ]
}
