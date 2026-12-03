import { dirname, join } from 'node:path';
import ts from 'typescript';

const factoryRoles = new Map([
  ['createSlice', 'Slice'],
  ['createAsyncThunk', 'Thunk'],
  ['createSelector', 'Selectors'],
  ['createDraftSafeSelector', 'Selectors'],
]);
const reduxPackages = new Set(['@reduxjs/toolkit', 'reselect']);

function reduxFile(entry) {
  const [layer, , directory, name] = entry.parts;
  if (layer === 'entities' && directory === 'model' && entry.parts.length === 4) {
    const match = /^(.+?)(Slice|Thunk|Model|Selectors)\.ts$/.exec(name);
    if (match) {
      return { name: match[1], role: match[2] };
    }
  }
  return undefined;
}

function reduxFactory(callee, checker, visited = new Set()) {
  // withTypes() produces a factory. Only its subsequent invocation declares a thunk or selector.
  if (
    ts.isCallExpression(callee) &&
    ts.isPropertyAccessExpression(callee.expression) &&
    callee.expression.name.text === 'withTypes'
  ) {
    return reduxFactory(callee.expression.expression, checker, visited);
  }

  const namespace = ts.isPropertyAccessExpression(callee);
  const binding = namespace ? callee.expression : callee;
  if (!ts.isIdentifier(binding)) {
    return undefined;
  }
  const symbol = checker.getSymbolAtLocation(binding);
  if (!symbol || visited.has(symbol)) {
    return undefined;
  }
  visited.add(symbol);
  const declaration = symbol.declarations?.[0];
  if (declaration && (ts.isImportSpecifier(declaration) || ts.isNamespaceImport(declaration))) {
    const clause = ts.isImportSpecifier(declaration)
      ? declaration.parent.parent
      : declaration.parent;
    if (reduxPackages.has(clause.parent.moduleSpecifier.text) && !clause.isTypeOnly) {
      if (namespace && ts.isNamespaceImport(declaration)) {
        return callee.name.text;
      }
      if (!namespace && ts.isImportSpecifier(declaration) && !declaration.isTypeOnly) {
        return (declaration.propertyName ?? declaration.name).text;
      }
      return undefined;
    }
  }
  if (namespace) {
    return undefined;
  }
  const target = symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
  const variable = target.valueDeclaration;
  if (
    variable &&
    ts.isVariableDeclaration(variable) &&
    variable.parent.flags & ts.NodeFlags.Const &&
    variable.initializer
  ) {
    return reduxFactory(variable.initializer, checker, visited);
  }
  return undefined;
}

function checkDeclarations(entry, role, checker, report) {
  function visit(node) {
    if (ts.isCallExpression(node)) {
      const factory = reduxFactory(node.expression, checker);
      const expected = factoryRoles.get(factory);
      if (expected && role !== expected) {
        report(entry, node, `declare ${factory} in entities/<slice>/model/<name>${expected}.ts`);
      }
      const options = node.arguments[0];
      if (factory === 'createSlice' && options && ts.isObjectLiteralExpression(options)) {
        const selectors = options.properties.find(
          ({ name }) =>
            name &&
            (ts.isIdentifier(name) || ts.isStringLiteral(name)) &&
            name.text === 'selectors',
        );
        if (selectors) {
          report(entry, selectors, 'declare slice selectors in the matching *Selectors.ts file');
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(entry.tree);

  if (role === 'Slice') {
    for (const statement of entry.tree.statements) {
      if (
        ts.isTypeAliasDeclaration(statement) ||
        ts.isInterfaceDeclaration(statement) ||
        ts.isEnumDeclaration(statement)
      ) {
        report(entry, statement, 'declare model types and enums in the matching *Model.ts file');
      } else if (
        ts.isFunctionDeclaration(statement) &&
        /^select[A-Z]/.test(statement.name?.text ?? '')
      ) {
        report(entry, statement, 'declare selectors in the matching *Selectors.ts file');
      } else if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          const { name, initializer } = declaration;
          if (
            ts.isIdentifier(name) &&
            /^select[A-Z]/.test(name.text) &&
            initializer &&
            (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer))
          ) {
            report(entry, declaration, 'declare selectors in the matching *Selectors.ts file');
          }
        }
      }
    }
  }
}

function forbiddenDependency(imported, owner, modules, visited) {
  if (
    !imported ||
    imported.parts[0] !== 'entities' ||
    imported.parts[1] !== owner ||
    visited.has(imported.file)
  ) {
    return undefined;
  }
  visited.add(imported.file);
  const role = reduxFile(imported)?.role;
  if (role === 'Slice' || role === 'Thunk') {
    return imported;
  }
  for (const { target } of imported.imports) {
    const blocked = forbiddenDependency(modules.get(target), owner, modules, visited);
    if (blocked) {
      return blocked;
    }
  }
  return undefined;
}

export function checkReduxModules(modules, checker, report) {
  for (const entry of modules.values()) {
    if (entry.parts[0] !== 'entities' || /\.(?:test|spec|d)\.tsx?$/.test(entry.file)) {
      continue;
    }
    const { name, role } = reduxFile(entry) ?? {};
    checkDeclarations(entry, role, checker, report);

    const companions =
      role === 'Slice' ? ['Model', 'Selectors'] : role === 'Thunk' ? ['Slice'] : [];
    for (const companion of companions) {
      const filename = `${name}${companion}.ts`;
      if (!modules.has(join(dirname(entry.file), filename))) {
        report(entry, entry.tree, `missing companion Redux module ${filename}`);
      }
    }

    if (role === 'Model' || role === 'Selectors') {
      for (const { specifier, target } of entry.imports) {
        const blocked = forbiddenDependency(
          modules.get(target),
          entry.parts[1],
          modules,
          new Set([entry.file]),
        );
        if (blocked) {
          report(
            entry,
            specifier,
            `${role} must be independent of ${blocked.parts.at(-1)} (via ${specifier.text})`,
          );
        }
      }
    }
  }
}
