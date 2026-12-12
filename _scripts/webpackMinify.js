// Modified from MinimizerPlugin.cssnanoMinify
// omitting `minimizerOptions` from cssnano 10
// As it rejects inputs like `{ module: undefined, ecma: 2020 }`
async function cssnano10Minify(
  input,
  sourceMap,
  minimizerOptions = {},
) {
  /**
   * @template T
   * @param {string} mod module to load
   * @returns {Promise<T>} loaded module
   */
  const load = async (mod) => {
    let exports

    try {
      exports = require(mod)

      return exports
    } catch (err) {
      let importESM

      try {
        // eslint-disable-next-line no-new-func
        importESM = new Function('id', 'return import(id)')
      } catch {
        importESM = null
      }

      if (
        /** @type {Error & { code: string }} */
        (err).code === 'ERR_REQUIRE_ESM' &&
        importESM
      ) {
        exports = await importESM(mod)

        return exports.default
      }

      throw err
    }
  }

  const postcss = require('postcss')
  const cssnano = require('cssnano')

  const [[name, source]] = Object.entries(input)
  const code = Buffer.isBuffer(source) ? source.toString() : source
  /** @type {import("postcss").ProcessOptions} */
  const postcssOptions = {
    from: name,
    .../** @type {{ processorOptions?: import("postcss").ProcessOptions }} */ (
      minimizerOptions
    ).processorOptions,
  }

  if (typeof postcssOptions.parser === 'string') {
    try {
      postcssOptions.parser = await load(postcssOptions.parser)
    } catch (error) {
      throw new Error(
        `Loading PostCSS "${postcssOptions.parser}" parser failed: ${
          /** @type {Error} */ (error).message
        }\n\n(@${name})`,
        { cause: error },
      )
    }
  }

  if (typeof postcssOptions.stringifier === 'string') {
    try {
      postcssOptions.stringifier = await load(postcssOptions.stringifier)
    } catch (error) {
      throw new Error(
        `Loading PostCSS "${postcssOptions.stringifier}" stringifier failed: ${
          /** @type {Error} */ (error).message
        }\n\n(@${name})`,
        { cause: error },
      )
    }
  }

  if (typeof postcssOptions.syntax === 'string') {
    try {
      postcssOptions.syntax = await load(postcssOptions.syntax)
    } catch (error) {
      throw new Error(
        `Loading PostCSS "${postcssOptions.syntax}" syntax failed: ${
          /** @type {Error} */ (error).message
        }\n\n(@${name})`,
        { cause: error },
      )
    }
  }

  if (sourceMap) {
    postcssOptions.map = { annotation: false }
  }

  const result = await postcss.default([cssnano()]).process(code, postcssOptions)

  return {
    code: result.css,
    map: result.map
      ? /** @type {RawSourceMap} */ (
        /** @type {unknown} */ (result.map.toJSON())
        )
      : undefined,
    warnings: result.warnings().map(String),
  }
}

module.exports = {
  cssnano10Minify,
}
