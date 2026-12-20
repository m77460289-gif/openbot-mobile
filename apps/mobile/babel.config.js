/**
 * Strip debug logging and debugger statements from app source in non-development
 * bundles (preview/release builds). Files inside node_modules are left untouched
 * so third-party libraries keep their own behavior.
 */
function stripDebugInProduction({ types: t }) {
  const isNodeModule = (state) =>
    typeof state.filename === 'string' && state.filename.includes('/node_modules/');
  const isConsoleMethod = (name) =>
    /^(log|info|warn|error|debug|trace|table|dir|dirxml|group|groupCollapsed|groupEnd|time|timeEnd|timeLog|count|countReset|assert|clear|profile|profileEnd)$/.test(
      name,
    );
  return {
    name: 'strip-console-and-debugger',
    visitor: {
      DebuggerStatement(path, state) {
        if (isNodeModule(state)) return;
        path.remove();
      },
      CallExpression(path, state) {
        if (isNodeModule(state)) return;
        const callee = path.get('callee');
        if (!callee.isMemberExpression()) return;
        const object = callee.get('object');
        const property = callee.get('property');
        if (!object.isIdentifier({ name: 'console' })) return;
        const name = property.isIdentifier() ? property.node.name : null;
        if (!name || !isConsoleMethod(name)) return;
        if (path.parentPath.isExpressionStatement()) {
          path.parentPath.remove();
        } else {
          path.replaceWith(t.unaryExpression('void', t.numericLiteral(0)));
        }
      },
    },
  };
}

module.exports = function (api) {
  const callerIsDev = api.caller((caller) =>
    typeof caller?.isDev === 'boolean' ? caller.isDev : null,
  );
  const isDev =
    typeof callerIsDev === 'boolean'
      ? callerIsDev
      : process.env.BABEL_ENV === 'development' || process.env.NODE_ENV === 'development';
  api.cache.using(() => (isDev ? 'development' : 'production'));

  return {
    presets: ['babel-preset-expo'],
    plugins: isDev ? [] : [stripDebugInProduction],
  };
};
