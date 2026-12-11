# Contributing

Use the frozen experiments as the scientific reference and add reproducible evidence for changes to data or calculations. Ordinary interface changes can be validated against the browser tests and existing results.

- Describe the issue, expected behavior, dataset ID, software version, and a minimal set of reproduction steps. Keep private imports and sensitive machine details out of reports.
- For a change to an analysis result, record the source version, parameters, random seed, and reliability limits. Keep unsuccessful runs in any new experimental record.
- For a change to user interaction, verify English and Chinese labels and include a screenshot or a browser test when appropriate.
- Run the production build, front-end scientific checks, and Python unit tests before proposing a change. Run heavier genuine-data checks separately. [Deployment](docs/DEPLOYMENT_GUIDE.md) · [Data rights](docs/DATA_RIGHTS.md)
