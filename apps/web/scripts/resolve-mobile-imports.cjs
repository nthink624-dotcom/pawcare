const path = require("node:path");
const ts = require("typescript");

const mobileSource = path.resolve(__dirname, "../../mobile/src");

// Each app uses @/ for its own source tree. Resolve mobile imports in that tree
// when compiling the mobile screen inside the local web app.
module.exports = function resolveMobileImports(source) {
  const directory = path.dirname(this.resourcePath);
  const file = ts.createSourceFile(this.resourcePath, source, ts.ScriptTarget.Latest, true);
  const imports = [];
  function visit(node) {
    if (ts.isStringLiteralLike(node) && node.text.startsWith("@/")) {
      const parent = node.parent;
      if (
        ts.isImportDeclaration(parent) ||
        ts.isExportDeclaration(parent) ||
        ts.isExternalModuleReference(parent) ||
        (ts.isLiteralTypeNode(parent) && ts.isImportTypeNode(parent.parent)) ||
        (ts.isCallExpression(parent) && parent.arguments[0] === node && (
          parent.expression.kind === ts.SyntaxKind.ImportKeyword ||
          (ts.isIdentifier(parent.expression) && parent.expression.text === "require")
        ))
      ) {
        imports.push(node);
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(file);

  for (const specifier of imports.reverse()) {
    const offset = specifier.getStart(file) + 1;
    const end = specifier.end - 1;
    const target = path.join(mobileSource, specifier.text.slice(2));
    const relative = path.relative(directory, target).split(path.sep).join("/");
    const resolved = relative.startsWith("../") ? relative : "./" + relative;
    source = source.slice(0, offset) + resolved + source.slice(end);
  }
  return source;
};
