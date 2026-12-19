import { Arch, build, Platform } from 'electron-builder'
import config from './ebuilder.config.mjs'

const args = process.argv

/** @type {Map<import('electron-builder').Platform, Map<import('electron-builder').Arch, Array<string>>>} */
let targets
const platform = process.platform

/** @type {Set<Arch>} */
const archSet = new Set()

for (let i = 2; i < args.length; i++) {
  switch (args[i]) {
    case 'x64':
      archSet.add(Arch.x64)
      break
    case 'arm64':
      archSet.add(Arch.arm64)
      break
    default:
      console.error(`Unsupported arch "${args[i]}". Supported: "x64", "arm64"`)
      process.exit(1)
  }
}

if (archSet.size === 0) {
  console.error('At least one arch needs to be passed. Supported: "x64", "arm64"')
  process.exit(1)
}

// technically electron-builder supports passing multiple archs to createTarget
// but in my testing that was slower in CI than creating multiple targets and calling build twice.
for (const arch of archSet) {
  if (platform === 'darwin') {
    targets = Platform.MAC.createTarget([
      'DMG',
      'zip',
      '7z',
    ], arch)
  } else if (platform === 'win32') {
    targets = Platform.WINDOWS.createTarget([
      'nsis',
      'zip',
      '7z',
      'portable',
    ], arch)
  } else if (platform === 'linux') {
    targets = Platform.LINUX.createTarget([
      'deb',
      'zip',
      '7z',
      'rpm',
      'AppImage',
      'pacman',
    ], arch)
  }

  const archName = Arch[arch]

  let archSpecificConfig = config

  if (archSet.size > 1) {
    console.log(`Building arch: ${archName}`)

    // electron-builder modifies the config object so we have to clone it
    // beforeBuild is a function so cannot be cloned with structuredClone

    const { beforeBuild, ...clonableConfig } = config

    archSpecificConfig = structuredClone(clonableConfig)

    archSpecificConfig.beforeBuild = beforeBuild
    archSpecificConfig.directories.output = `./build/${archName}/`
  }

  const output = await build({ targets, config: archSpecificConfig, publish: 'never' })
  console.log(output)
}
