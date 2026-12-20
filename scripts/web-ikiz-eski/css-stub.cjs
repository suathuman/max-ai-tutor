const M = require("node:module"); const orig = M._load;
M._load = function (req, ...rest) { if (typeof req === "string" && req.endsWith(".css")) return {}; return orig.call(this, req, ...rest); };
globalThis.React = require("~/max-wt-webikiz/apps/web/node_modules/react");
