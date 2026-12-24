Please see [the **Contributing** section of the README](https://github.com/FarmBot/Farmbot-Web-App#contributing).

## Finding untested frontend functions

Run `bun test`, then `bundle exec rake check_file_coverage:fe frontend/app.tsx`.
If functions are missing, run the suggested command to list their names and
one-based source locations. To limit the run, append one or more test files.

```sh
bun run coverage-functions frontend/app.tsx
bun run coverage-functions frontend/app.tsx ./frontend/__tests__/app_test.tsx
```

Bun's LCOV reports function totals. The diagnostic run tracks entry into
each source function, including nested callbacks, so its counts can differ
from Bun's. It preserves `coverage_fe/lcov.info` and exits with status 2 if
any functions were missed. Use the regular LCOV report for coverage checks.

# TODO

## UX
* find strings that aren't picked up by the language helper
* find elements that don't have a `title` to help users understand what the button does

## Code refactoring and documentation
* search for `// eslint-disable-next-line` and typecasts

    some may be fixable with refactoring, while others may be:
    * for testing purposes
    * for readability or code understandability
    * due to broken dependency typings
* refactor CSS
* write tests for untested code and refactor unnecessary branches
* find confusing or unclear functions or code that could benefit from documentation
* find outdated comments and typos in documentation
* update this document with additional areas of maintenance concern
* see also: https://codeclimate.com/github/FarmBot/Farmbot-Web-App/maintainability
