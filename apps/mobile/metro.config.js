// NATIVE.md §1.3 (2026-08-04) — packages/core ve packages/voice, Next.js'in
// webpack'ının anladığı TS "Bundler" moduleResolution kuralıyla yazılmış
// (import'larda `./foo.js` yazılıp gerçekte `./foo.ts` çözülüyor — tsconfig.
// base.json'daki moduleResolution:"Bundler" + webpack'ın kendi TS desteği
// bunu otomatik yapıyor). Metro AYNI TRIKI YAPMIYOR — `.js` yazılan bir
// import'u BİREBİR `.js` dosyası arıyor, `.ts` kaynağa düşmüyor (gerçek
// hatayla bulundu: "Unable to resolve module ./call-state-machine.js").
//
// Web tarafını (Next.js) BOZMAMAK için packages/core'daki import'lar
// DEĞİŞTİRİLMEDİ (hâlâ `.js` yazıyorlar, doğru — TS'in kendi kuralı bu).
// Bunun yerine Metro'ya, `.js` bulamazsa `.ts`/`.tsx` dene diyen küçük bir
// resolver eklendi — tek taraflı, yalnız bu paketin (mobile) build'ini
// etkiliyor.
const { getDefaultConfig } = require("expo/metro-config");
const path = require("node:path");

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, "../..");

const config = getDefaultConfig(projectRoot);

// Monorepo desteği — kök node_modules ve workspace paketlerini görsün.
config.watchFolders = [monorepoRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, "node_modules"),
  path.resolve(monorepoRoot, "node_modules"),
];

// `.js` importu gerçek `.js` olarak bulunamazsa `.ts`/`.tsx`'e düş.
const defaultResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  try {
    return (defaultResolveRequest ?? context.resolveRequest)(context, moduleName, platform);
  } catch (err) {
    if (moduleName.endsWith(".js")) {
      const withoutExt = moduleName.slice(0, -3);
      for (const ext of [".ts", ".tsx"]) {
        try {
          return (defaultResolveRequest ?? context.resolveRequest)(context, withoutExt + ext, platform);
        } catch {
          // dene, sıradaki uzantıya geç
        }
      }
    }
    throw err;
  }
};

module.exports = config;
