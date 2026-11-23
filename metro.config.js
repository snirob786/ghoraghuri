const path = require('path');
const {getDefaultConfig, mergeConfig} = require('@react-native/metro-config');

// The website in web/ is its own package (Next.js, React 19); keep Metro from crawling or bundling it.
const webDir = path.join(__dirname, 'web').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const defaults = getDefaultConfig(__dirname);
const config = {
  resolver: {blockList: [defaults.resolver.blockList, new RegExp(`^${webDir}[/\\\\].*`)].flat()},
};

module.exports = mergeConfig(defaults, config);
