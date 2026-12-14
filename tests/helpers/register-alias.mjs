// Usage: node --experimental-strip-types --import ./tests/helpers/register-alias.mjs ...
import { register } from 'node:module'

register('./alias-hooks.mjs', import.meta.url)
