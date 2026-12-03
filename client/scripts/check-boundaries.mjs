import { dirname, relative, resolve, sep } from 'node:path';
import ts from 'typescript';
import { checkComponentProps } from './check-component-props.mjs';
import { checkReduxModules } from './check-redux-modules.mjs';

const configPath = resolve('tsconfig.json');
const root = resolve('src');
const layers = ['app', 'pages', 'widgets', 'features', 'entities', 'shared'];
const slicedLayers = new Set(['pages', 'widgets', 'features', 'entities']);

const config = ts.readConfigFile(configPath, ts.sys.readFile);
if (config.error) {
  throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, '\n'));
}
if (!ts.sys.directoryExists(root)) {
  throw new Error(`Source directory not found: ${root}`);
}
const { options } = ts.parseJsonConfigFileContent(config.config, ts.sys, dirname(configPath));
const resolutionCache = ts.createModuleResolutionCache(
  dirname(configPath),
  (path) => path,
  options,
);
const aliases = Object.entries(options.paths ?? {});
const relativeSpecifier = /^\.{1,2}(?:\/|$)/;

function aliasTarget(specifier) {
  for (const [pattern, [target]] of aliases) {
    const [prefix, suffix] = pattern.split('*');
    if (suffix === undefined && specifier === prefix) {
      return target;
    }
    if (suffix !== undefined && specifier.startsWith(prefix) && specifier.endsWith(suffix)) {
      const wildcard = specifier.slice(prefix.length, specifier.length - suffix.length);
      return target.replace('*', wildcard);
    }
  }
  return undefined;
}

function resolveDependency(specifier, importer) {
  // Vite assets can carry a query such as ?url. Their paths still have FSD owners.
  const path = specifier.split('?')[0];
  const alias = aliasTarget(path);
  const vitePath = path.startsWith('/src/') ? resolve(dirname(configPath), `.${path}`) : undefined;
  const resolved = ts.resolveModuleName(
    vitePath ?? path,
    importer,
    options,
    ts.sys,
    resolutionCache,
  ).resolvedModule?.resolvedFileName;
  let target = resolved ? resolve(resolved) : vitePath;
  if (!target && alias) {
    target = resolve(options.baseUrl ?? dirname(configPath), alias);
  } else if (!target && relativeSpecifier.test(path)) {
    target = resolve(dirname(importer), path);
  }
  return { target, aliased: alias !== undefined };
}

function moduleSpecifier(node) {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
    return node.moduleSpecifier;
  }
  if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
    return node.arguments[0];
  }
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
    return node.argument.literal;
  }
  if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
    return node.moduleReference.expression;
  }
  return undefined;
}

function readModule(file, tree) {
  const imports = [];
  function visit(node) {
    const specifier = moduleSpecifier(node);
    if (specifier && ts.isStringLiteralLike(specifier)) {
      imports.push({
        node,
        specifier,
        ...resolveDependency(specifier.text, file),
      });
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return { file, tree, imports, parts: relative(root, file).split(sep) };
}

function checkBoundary(entry, dependency, report) {
  const { target, aliased, specifier } = dependency;
  const [sourceLayer, sourceSlice] = entry.parts;
  if (!target || !layers.includes(sourceLayer)) {
    return;
  }
  const destination = relative(root, target).split(sep);
  const [targetLayer, targetSlice] = destination;
  if (!layers.includes(targetLayer)) {
    return;
  }
  const display = JSON.stringify(specifier.text);
  const storeHooks = destination.join('/').replace(/\.tsx?$/, '') === 'app/store/hooks';
  if (
    layers.indexOf(targetLayer) < layers.indexOf(sourceLayer) &&
    !(storeHooks && sourceLayer !== 'shared')
  ) {
    report(entry, specifier, `upward import ${display} from ${sourceLayer} to ${targetLayer}`);
    return;
  }
  if (sourceLayer === targetLayer) {
    if (slicedLayers.has(sourceLayer) && sourceSlice !== targetSlice) {
      report(
        entry,
        specifier,
        `import ${display} crosses ${sourceLayer} slices (${sourceSlice} → ${targetSlice})`,
      );
    } else if (!relativeSpecifier.test(specifier.text)) {
      report(entry, specifier, `use a relative import within ${sourceLayer}: ${display}`);
    }
  } else if (!aliased) {
    report(
      entry,
      specifier,
      `use a configured alias between ${sourceLayer} and ${targetLayer}: ${display}`,
    );
  }
}

const errors = [];
function report(entry, node, message) {
  const position = entry.tree.getLineAndCharacterOfPosition(node.getStart(entry.tree));
  errors.push(`${entry.parts.join('/')}:${position.line + 1}:${position.character + 1} ${message}`);
}

// TypeScript enumerates paths with '/' on every platform. Use native absolute
// paths for both Map keys and lookups made by resolve() and join().
const files = ts.sys
  .readDirectory(root, ['.ts', '.tsx'])
  .map((file) => resolve(file))
  .sort();
const program = ts.createProgram(files, options);
const checker = program.getTypeChecker();
const modules = new Map(files.map((file) => [file, readModule(file, program.getSourceFile(file))]));
for (const entry of modules.values()) {
  if (entry.tree.languageVariant === ts.LanguageVariant.JSX) {
    checkComponentProps(entry, checker, report);
  }
  for (const dependency of entry.imports) {
    checkBoundary(entry, dependency, report);
  }
}
checkReduxModules(modules, checker, report);

if (errors.length) {
  process.stderr.write(`${errors.join('\n')}\n`);
  process.exitCode = 1;
} else {
  process.stdout.write('FSD boundaries and entity Redux modules: OK\n');
}
