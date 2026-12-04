const fs = require("node:fs");
const path = require("node:path");
const postcss = require("postcss");

const mobileDocument = "html:has(.pm-local-mobile-owner)";

module.exports = () => ({
  postcssPlugin: "petmanager-local-mobile",
  Once(root, { result }) {
    root.walkAtRules("petmanager-local-mobile-source", (marker) => {
      marker.name = "source";
    });
    root.walkAtRules("petmanager-local-mobile-styles", (marker) => {
      const mobileStyles = path.resolve(path.dirname(result.opts.from), JSON.parse(marker.params));
      const styles = postcss.parse(fs.readFileSync(mobileStyles, "utf8"), { from: mobileStyles });
      styles.walkAtRules((rule) => {
        if (["import", "source", "utility", "font-face"].includes(rule.name)) rule.remove();
      });
      styles.walkRules((rule) => {
        for (let parent = rule.parent; parent; parent = parent.parent) {
          if (parent.type === "atrule" && parent.name.endsWith("keyframes")) return;
        }
        rule.selectors = rule.selectors.map((selector) => {
          if (/^(?:html|:root)(?=\W|$)/.test(selector)) {
            return selector.replace(/^(?:html|:root)/, mobileDocument);
          }
          return `${mobileDocument} ${selector}`;
        });
      });
      styles.walkDecls("--font-ui-ko", (declaration) => {
        declaration.value = declaration.value.replace('"Pretendard Variable"', 'var(--font-pretendard, "Pretendard Variable")');
      });
      marker.replaceWith(styles.nodes);
      result.messages.push({ type: "dependency", plugin: "petmanager-local-mobile", file: mobileStyles, parent: result.opts.from });
    });
  },
});
module.exports.postcss = true;
