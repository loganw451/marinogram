# Project instructions

## Product

This repository contains a privacy-focused Chrome Manifest V3
extension that adds an independent favourite-account bar to
instagram.com.

## Engineering rules

- Use TypeScript in strict mode.
- Keep Instagram DOM selectors inside `src/content/selectors.ts`.
- Do not access Instagram cookies, messages, network requests or private APIs.
- Do not add permissions without explaining why they are required.
- Store user data only through the favourites repository abstraction.
- UI injected into Instagram must use Shadow DOM.
- All injected elements must use accessible buttons and keyboard navigation.
- Avoid dependencies unless they materially improve reliability.
- Never silently discard stored favourites during a schema migration.

## Verification

Before declaring a task complete:

- Run type checking.
- Run linting.
- Run unit tests.
- Build the unpacked extension.
- Review the generated manifest.
- Report anything that requires manual testing on Instagram.

## Definition of done

A change is complete only when its tests pass, the production build
succeeds, and the diff has been reviewed for unnecessary permissions,
privacy problems and brittle Instagram selectors.
