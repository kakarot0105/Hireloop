// Resolve hooks for integration tests: lets plain Node load project files that
// use the "@/..." alias and extensionless relative imports, the way Next does.
import { statSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

function isFile(candidate) {
  try {
    return statSync(candidate).isFile()
  } catch {
    return false
  }
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'next/server' || specifier === 'next/headers') {
    return nextResolve(`${specifier}.js`, context)
  }

  const parent = context.parentURL || ''
  const fromProject = parent.startsWith('file:') && !parent.includes('/node_modules/')
  let target = null

  if (specifier.startsWith('@/')) {
    target = path.join(root, specifier.slice(2))
  } else if (fromProject && (specifier.startsWith('./') || specifier.startsWith('../'))) {
    target = path.resolve(path.dirname(fileURLToPath(parent)), specifier)
  }

  if (target && !isFile(target)) {
    for (const candidate of [`${target}.ts`, `${target}.tsx`, path.join(target, 'index.ts')]) {
      if (isFile(candidate)) return nextResolve(pathToFileURL(candidate).href, context)
    }
  } else if (target && specifier.startsWith('@/')) {
    return nextResolve(pathToFileURL(target).href, context)
  }

  return nextResolve(specifier, context)
}
