import ts from 'typescript';

function isComponentFunction(node) {
  if (
    !ts.isFunctionDeclaration(node) &&
    !ts.isFunctionExpression(node) &&
    !ts.isArrowFunction(node)
  ) {
    return false;
  }
  const name = node.name ?? (ts.isVariableDeclaration(node.parent) ? node.parent.name : undefined);
  return Boolean(
    (name && ts.isIdentifier(name) && /^[A-Z]/.test(name.text)) ||
      node.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.DefaultKeyword) ||
      ts.isExportAssignment(node.parent),
  );
}

export function checkComponentProps(entry, checker, report) {
  const namespace = checker.resolveName('JSX', entry.tree, ts.SymbolFlags.Namespace, false);
  const element =
    namespace && checker.getExportsOfModule(namespace).find((item) => item.name === 'Element');
  if (!element) {
    return;
  }
  const jsxElement = checker.getDeclaredTypeOfSymbol(element);

  function checkParameter(node) {
    const props = node.parameters[0];
    const type = checker.getTypeAtLocation(props);
    const literal = type.getSymbol()?.declarations?.find(ts.isTypeLiteralNode);
    if (!literal || literal.getSourceFile().isDeclarationFile) {
      return;
    }

    const result = checker.getReturnTypeOfSignature(checker.getSignatureFromDeclaration(node));
    const variants = result.isUnion() ? result.types : [result];
    const returnsElement = variants.some(
      (part) => part.flags & ts.TypeFlags.Object && checker.isTypeAssignableTo(part, jsxElement),
    );
    if (returnsElement) {
      report(entry, props, 'declare object-shaped component props with an interface');
    }
  }

  function visit(node) {
    if (isComponentFunction(node) && node.body && node.parameters.length) {
      checkParameter(node);
    }
    ts.forEachChild(node, visit);
  }
  visit(entry.tree);
}
