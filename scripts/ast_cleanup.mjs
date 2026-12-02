import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const [, , inputPath, outputPath] = process.argv;
if (!inputPath || !outputPath) {
  process.stderr.write("Usage: node ast_cleanup.mjs <input.js> <output.clean.js>\n");
  process.exit(1);
}

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const cwdRequire = createRequire(path.join(process.cwd(), "package.json"));
const localRequire = createRequire(import.meta.url);

function loadDep(pkgName) {
  try {
    return cwdRequire(pkgName);
  } catch {
    try {
      return localRequire(pkgName);
    } catch {
      process.stderr.write(
        `Missing dependency "${pkgName}". Install once via: npm --prefix "${scriptsDir}" install\n`
      );
      process.exit(1);
    }
  }
}

const parser = loadDep("@babel/parser");
const traverseMod = loadDep("@babel/traverse");
const generatorMod = loadDep("@babel/generator");
const t = loadDep("@babel/types");

const traverse = traverseMod.default ?? traverseMod;
const generate = generatorMod.default ?? generatorMod;

function hasLexicalDeclaration(statements) {
  return statements.some(
    (stmt) =>
      (t.isVariableDeclaration(stmt) && stmt.kind !== "var") ||
      t.isFunctionDeclaration(stmt) ||
      t.isClassDeclaration(stmt)
  );
}

const source = fs.readFileSync(path.resolve(inputPath), "utf8");
const ast = parser.parse(source, {
  sourceType: "unambiguous",
  errorRecovery: true
});

traverse(ast, {
  StringLiteral(nodePath) {
    if (nodePath.node.extra) {
      delete nodePath.node.extra;
    }
  },
  NumericLiteral(nodePath) {
    if (nodePath.node.extra) {
      delete nodePath.node.extra;
    }
  },
  MemberExpression(nodePath) {
    const prop = nodePath.node.property;
    if (nodePath.node.computed && t.isStringLiteral(prop) && t.isValidIdentifier(prop.value)) {
      nodePath.node.property = t.identifier(prop.value);
      nodePath.node.computed = false;
    }
  },
  "BinaryExpression|UnaryExpression|LogicalExpression": {
    exit(nodePath) {
      const evaluated = nodePath.evaluate();
      if (!evaluated.confident) {
        return;
      }
      const val = evaluated.value;
      if (
        typeof val === "string" ||
        typeof val === "boolean" ||
        (typeof val === "number" && Number.isFinite(val))
      ) {
        nodePath.replaceWith(t.valueToNode(val));
      }
    }
  },
  ConditionalExpression: {
    exit(nodePath) {
      const testEval = nodePath.get("test").evaluate();
      if (testEval.confident) {
        nodePath.replaceWith(testEval.value ? nodePath.node.consequent : nodePath.node.alternate);
      }
    }
  },
  IfStatement: {
    exit(nodePath) {
      const testEval = nodePath.get("test").evaluate();
      if (!testEval.confident) {
        return;
      }
      const branch = testEval.value ? nodePath.node.consequent : nodePath.node.alternate;
      if (!branch) {
        nodePath.remove();
        return;
      }
      if (t.isBlockStatement(branch) && !hasLexicalDeclaration(branch.body)) {
        nodePath.replaceWithMultiple(branch.body);
      } else {
        nodePath.replaceWith(branch);
      }
    }
  }
});

const output = generate(ast, {
  comments: false,
  compact: false,
  jsescOption: { minimal: true }
});

fs.writeFileSync(path.resolve(outputPath), `${output.code}\n`, "utf8");
