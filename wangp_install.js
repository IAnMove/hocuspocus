// The heavy AI bundle belongs to the local path only. The three media
// modes use the same verified environment, even when enabled separately.
const runtime = require('./runtime_install')
module.exports = {
  requires: {bundle: 'ai'},
  run: [
    ...runtime.preflight('wangp'),
    ...runtime.hfLogin('{{args.login}}'),
    {when: "{{args.audio && !exists('app/postprocessing/seedvc/__init__.py')}}", method: 'shell.run', params: {
      message: runtime.guarded('git clone --depth 1 --branch v1.0.0 https://github.com/Blizaine/maestro-seedvc app/postprocessing/seedvc'),
    }},
    ...runtime.installEngines(['wangp']),
    {method: 'script.return', params: {success: true}},
  ],
}
