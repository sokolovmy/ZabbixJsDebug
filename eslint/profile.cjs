// ESLint 9 flat config factory. Mask a macro with an equally long identifier.
module.exports = function (naming = 'modern', files = ['scripts/**/*.js']) {
  const processor = {
    preprocess(text) {
      return [text.replace(/\{\$[A-Z0-9_.]+\}/g, (s) => '0'.padEnd(s.length))];
    },
    postprocess(lists) {
      return lists.flat();
    },
  };
  return {
    files,
    processor,
    languageOptions: {
      ecmaVersion: 2016,
      sourceType: 'script',
      parserOptions: { ecmaFeatures: { globalReturn: true } },
      globals: {
        ...Object.fromEntries(
          'XML console btoa atob md5 sha256 hmac sign HTTPAUTH_NONE HTTPAUTH_BASIC HTTPAUTH_DIGEST HTTPAUTH_NEGOTIATE HTTPAUTH_NTLM'
            .split(' ')
            .map((name) => [name, 'readonly']),
        ),
        value: 'readonly',
        Zabbix: 'readonly',
        HttpRequest: naming === 'legacy' ? 'off' : 'readonly',
        CurlHttpRequest: naming === 'modern' ? 'off' : 'readonly',
        Promise: 'off',
        Map: 'off',
        Set: 'off',
      },
    },
    rules: {
      'no-undef': 'error',
      'no-const-assign': 'error',
      'no-restricted-syntax': [
        'error',
        ...[
          'ArrowFunctionExpression',
          'ClassDeclaration',
          'ClassExpression',
          'TemplateLiteral',
          'ForOfStatement',
          'VariableDeclaration[kind="let"]',
          'ObjectPattern',
          'ArrayPattern',
          'RestElement',
          'SpreadElement',
          'AssignmentPattern',
          'Property[method=true][computed=true]',
          'FunctionExpression[generator=true]',
          'FunctionDeclaration[generator=true]',
        ].map((selector) => ({
          selector,
          message: 'This syntax is outside the supported Duktape profile.',
        })),
      ],
    },
  };
};
