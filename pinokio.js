const path = require('path')
const runtimeCatalog = require('./app/runtime/profiles.json')
const components = require('./install_components')
module.exports = {
  version: "8.0",
  title: "HocusPocus · Creation Lab",
  description: "A local creation studio, forked from Maestro, for directing persistent worlds across video, images, sound, comics and 3D. Includes recoverable Director pipelines and optimized MiniMax H3 generation. Start with the lightweight studio and remote providers. Add compatible local engines individually.",
  icon: "hocuspocus-icon.png",
  menu: async (kernel, info) => {
    const optionalAvailable = engine => {
      // Unknown inventory is not proof of incompatibility; never hide Start.
      const rawArch = typeof kernel.arch === 'string' ? kernel.arch.toLowerCase() : ''
      const arch = rawArch === 'unknown' ? ''
        : {amd64: 'x64', x86_64: 'x64', aarch64: 'arm64'}[rawArch] || rawArch
      const gpu = typeof kernel.gpu === 'string' ? kernel.gpu.toLowerCase() : ''
      return (!kernel.platform || runtimeCatalog.engines[engine].platforms.includes(kernel.platform)) &&
        (!arch || runtimeCatalog.architectures.includes(arch)) &&
        (!gpu || gpu === 'unknown' || runtimeCatalog.accelerators.includes(gpu))
    }
    // Entries of components that hide on hardware their engine does not support.
    const filterOptional = items => items.filter(item =>
      !(item.href in components.gatedEngines) || optionalAvailable(components.gatedEngines[item.href])
    ).map(item => item.menu ? {...item, menu: filterOptional(item.menu)} : item)
    // Do not gate this menu on kernel.gpu. Pinokio can render an app menu
    // before its hardware inventory has populated that property, which would
    // hide Start from supported systems. install.js checks the hardware when it
    // runs and installs only the engines this machine supports.
    // install.js leaves app/.install.incomplete behind until its last step, so a first install that
    // failed or was stopped (app/env already exists) offers Install again instead of Start.
    let installed = info.exists("app/env") && !info.exists("app/.install.incomplete")
    // Install selected the core/remote runtime: no WanGP models or compiler.
    let coreOnly = info.exists("app/.runtime/core.managed") && !info.exists("app/.runtime/wangp.managed")
    let running = {
      install: info.running("install.js"),
      start: info.running("start.js"),
      update: info.running("update.js"),
      ui_build: info.running("ui_build.js"),
      reset: info.running("reset.js")
    }
    if (running.install) {
      return [{
        default: true,
        icon: "fa-solid fa-plug",
        text: "Installing",
        href: "install.js",
      }]
    } else if (running.ui_build && !running.start && !running.update) {
      return [{default: true, icon: "fa-solid fa-display", text: "Preparing Web UI", href: "ui_build.js"}]
    } else if (installed) {
      if (running.start) {
        let local = info.local("start.js")
        if (local && local.url) {
          return [{
            default: true,
            icon: "fa-solid fa-rocket",
            text: "Open Web UI",
            href: local.url,
          }, {
            icon: 'fa-solid fa-terminal',
            text: "Terminal",
            href: "start.js",
          }]
        } else {
          return [{
            icon: 'fa-solid fa-terminal',
            text: "Terminal",
            href: "start.js",
          }]
        }
      } else if (running.update) {
        return [{
          default: true,
          icon: 'fa-solid fa-terminal',
          text: "Updating",
          href: "update.js",
        }]
      } else if (running.reset) {
        return [{
          default: true,
          icon: 'fa-solid fa-terminal',
          text: "Resetting",
          href: "reset.js",
        }]
      } else {
        return [{
          icon: "fa-solid fa-power-off",
          text: "Start",
          href: "start.js",
        }, {
          icon: "fa-solid fa-plug",
          text: "Update",
          href: "update.js",
        }, {
          icon: "fa-solid fa-puzzle-piece",
          text: "Add features",
          href: "install.js",
        }, {
          icon: "fa-solid fa-display",
          text: "Repair Web UI",
          href: "ui_build.js",
          params: {force: true},
        }, ...(coreOnly ? [] : [{
          icon: "fa-regular fa-folder-open",
          text: "LoRAs",
          menu: [{
            icon: "fa-regular fa-folder-open",
            text: "T2V LoRAs",
            href: "app/loras",
            fs: true
          }, {
            icon: "fa-regular fa-folder-open",
            text: "I2V LoRAs",
            href: "app/loras_i2v",
            fs: true
          }]
        }]), {
          icon: "fa-solid fa-ellipsis",
          text: "Advanced",
          menu: [...(coreOnly ? [] : components.menuItems(info, 'always')), {
            icon: "fa-solid fa-comment-dots",
            text: "Install or repair offline lip sync",
            href: "speech_install.js",
          }, ...(coreOnly ? [] : [{
            icon: "fa-solid fa-bolt",
            text: "Start compiled (experimental)",
            href: "start.js",
            params: {
              compile: true
            }
          }, {
            icon: "fa-solid fa-key",
            text: "Log in to Hugging Face",
            href: "hf_login.js",
          }]), ...(coreOnly || (kernel.platform || require("os").platform()) === "darwin" ? [] : components.menuItems(info, 'nvidia'))]
        }, {
          icon: "fa-regular fa-circle-xmark",
          text: "<div><strong>Reset</strong><div>Revert to pre-install state</div></div>",
          href: "reset.js",
          confirm: "Are you sure you wish to reset the app?"
        }].flatMap(item => filterOptional([item]))
      }
    } else {
      return [{
        default: true,
        icon: "fa-solid fa-plug",
        text: "Install",
        href: "install.js",
      }]
    }
  }
}
