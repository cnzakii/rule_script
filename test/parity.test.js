const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

async function renderMihomo() {
  const src = fs.readFileSync(path.join(__dirname, "..", "rule", "mihomo", "overwrite.js"), "utf8");
  const ctx = {
    console,
    $arguments: {},
    $options: { nodeSourceName: "Mix" },
    produceArtifact: async () => [{ name: "HK 01", type: "ss" }],
  };
  vm.createContext(ctx);
  vm.runInContext(`${src}\nthis.__main = main;`, ctx);
  return await ctx.__main({});
}

async function renderLoon() {
  const src = fs.readFileSync(path.join(__dirname, "..", "rule", "loon", "overwrite.js"), "utf8");
  const out = await vm.runInNewContext(`(async () => { ${src}\nreturn $content; })()`, {
    URLSearchParams,
    $content: "[Remote Proxy]\nAirport = https://example.com/nodes,enabled=true",
    $arguments: { officialUrl: "https://example.com/official" },
    $substore: { http: { get: async () => ({ body: "[General]\ndns-server=119.29.29.29" }) } },
  });
  const groupLines = out.split(/\r?\n/).filter(l => / = select,/.test(l));
  const groups = {};
  for (const line of groupLines) {
    const sep = line.indexOf(" = ");
    const name = line.slice(0, sep);
    const rest = line.slice(sep + 3);
    const iconMatch = rest.match(/img-url\s*=\s*(\S+)/);
    const firstPolicy = rest.split(",")[1].trim();
    groups[name.trim()] = { firstPolicy, icon: iconMatch ? iconMatch[1] : "" };
  }
  return groups;
}

async function main() {
  const mihomo = await renderMihomo();
  const loonGroups = await renderLoon();

  const mihomoGroups = {};
  for (const g of mihomo["proxy-groups"]) {
    mihomoGroups[g.name] = { firstPolicy: (g.proxies || [])[0] || "", icon: g.icon || "" };
  }

  const sharedDirectFirst = ["游戏下载", "Steam", "游戏", "Speedtest", "Apple", "国内网站"];
  const sharedProxyFirst = [
    "OpenAI", "Anthropic", "Gemini", "Telegram", "GitHub", "Discord", "Twitter",
    "YouTube", "Google", "Microsoft", "Netflix", "Spotify", "TikTok",
    "Bilibili", "Bahamut", "GlobalMedia",
  ];

  for (const name of [...sharedDirectFirst, ...sharedProxyFirst]) {
    assert.ok(mihomoGroups[name], `Mihomo missing shared group: ${name}`);
    assert.ok(loonGroups[name], `Loon missing shared group: ${name}`);
    assert.strictEqual(
      mihomoGroups[name].icon,
      loonGroups[name].icon,
      `Icon mismatch between Mihomo and Loon for group ${name}`
    );
  }

  for (const name of sharedDirectFirst) {
    assert.strictEqual(mihomoGroups[name].firstPolicy, "DIRECT", `Mihomo ${name} should default to DIRECT`);
    assert.strictEqual(loonGroups[name].firstPolicy, "DIRECT", `Loon ${name} should default to DIRECT`);
  }

  for (const name of sharedProxyFirst) {
    assert.strictEqual(mihomoGroups[name].firstPolicy, "代理选择", `Mihomo ${name} should default to 代理选择`);
    assert.strictEqual(loonGroups[name].firstPolicy, "代理选择", `Loon ${name} should default to 代理选择`);
  }

  console.log("cross-platform parity tests passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
