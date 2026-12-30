const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// The ES module wrapper that "obscenity" publishes for web crashes in Metro.
// Use its CommonJS build everywhere, which is what iOS and Android already get.
const obscenity = require.resolve('obscenity');
config.resolver.resolveRequest = (context, moduleName, platform) =>
  moduleName === 'obscenity'
    ? { type: 'sourceFile', filePath: obscenity }
    : context.resolveRequest(context, moduleName, platform);

module.exports = config;
