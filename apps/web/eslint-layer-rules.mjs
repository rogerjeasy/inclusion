// Layer rules (architecture §6.2), enforced via no-restricted-imports.
const fb = ['firebase', 'firebase/*', 'fhirclient', 'fhirclient/*'];
export default [
  {
    files: ['src/domain/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '**/infra/**',
                '**/records/**',
                '**/application/**',
                '**/ui/**',
                ...fb,
                'react',
                'react-dom',
              ],
              message: 'Domain is pure: it may depend only on @inclusion/schema.',
            },
          ],
        },
      ],
      'no-restricted-globals': ['error', 'fetch', 'localStorage', 'indexedDB', 'crypto'],
    },
  },
  {
    files: ['src/ui/**', 'src/viewer/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/infra/**', ...fb],
              message: 'UI may depend only on the application layer.',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/application/**', 'src/records/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: fb, message: 'Only src/infra may import Firebase, network or crypto SDKs.' },
          ],
        },
      ],
    },
  },
];
