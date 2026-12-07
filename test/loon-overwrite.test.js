const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const script = fs.readFileSync(path.join(__dirname, "..", "rule", "loon", "overwrite.js"), "utf8");

async function render(official, disableDoH = false, extraArgs = {}) {
  let requests = 0;
  const output = await vm.runInNewContext(`(async () => { ${script}\nreturn $content; })()`, {
    URLSearchParams,
    $content: "[Remote Proxy]\nAmyTelecom = https://example.com/nodes,enabled=true",
    $arguments: { officialUrl: "https://example.com/official", disableDoH, ...extraArgs },
    $substore: { http: { get: async () => { requests++; return { body: official }; } } },
  });
  assert.strictEqual(requests, 1);
  return output;
}

async function main() {
  const general = "[General]\ndns-server=119.29.29.29\ndoh-server=https://example.com/dns-query";
  const hosts = "node-a.example.com = entry-a.example.com\nnode-b.example.com = entry-b.example.com";
  const withoutHost = await render(general);
  const withHost = await render(`${general}\n[Host]\n# upstream mappings\n${hosts}\n[Proxy]\n`.replace(/\n/g, "\r\n"));
  assert.ok(withHost.includes(`[Host]\n${hosts}\n\n`));
  assert.strictEqual(withHost.replace(`[Host]\n${hosts}\n\n`, ""), withoutHost);
  assert.ok(!withoutHost.includes("[Host]"));
  const noDoH = await render(`${general}\n[Host]\n${hosts}`, true);
  assert.ok(!noDoH.includes("doh-server="));
  assert.ok(noDoH.includes(`[Host]\n${hosts}`));
  assert.ok(withHost.includes("Proxy/Proxy.list, policy=代理选择, tag=Proxy, enabled=true"));
  assert.ok(!withHost.includes("Proxy/Proxy.list, policy=Final"));
  assert.ok(withHost.includes("BiliBiliIntl/BiliBiliIntl.list, policy=Bilibili"));
  assert.ok(!withHost.includes("BiliBili/BiliBili.list, policy=Bilibili"));
  assert.ok(withHost.includes("Game/GameDownload/GameDownload.list, policy=游戏下载, tag=GameDownload, enabled=true"));
  assert.ok(withHost.includes("SteamCN/SteamCN.list, policy=游戏下载, tag=SteamCN, enabled=true"));
  assert.ok(withHost.includes("Steam/Steam.list, policy=Steam, tag=Steam, enabled=true"));
  assert.ok(withHost.includes("AND,((PROTOCOL,UDP),(DEST-PORT,3478)),DIRECT"));
  assert.ok(withHost.includes("DOMAIN-SUFFIX,steamcontent.com,游戏下载"));
  assert.ok(withHost.includes("游戏下载 = select, DIRECT,"));
  assert.ok(withHost.includes("Steam = select, DIRECT,"));
  assert.ok(withHost.includes("游戏 = select, DIRECT,"));
  const withExtras = await render(general, false, {
    extraDirectDomains: "private.example.com, +.corp.example.org",
    extraDirectIps: "198.51.100.10, 2001:db8::1",
  });
  assert.ok(withExtras.includes("DOMAIN-SUFFIX,private.example.com,DIRECT"));
  assert.ok(withExtras.includes("DOMAIN-SUFFIX,corp.example.org,DIRECT"));
  assert.ok(withExtras.includes("IP-CIDR,198.51.100.10/32,DIRECT,no-resolve"));
  assert.ok(withExtras.includes("IP-CIDR6,2001:db8::1/128,DIRECT,no-resolve"));
  await assert.rejects(render("[Host]\n" + hosts), /did not return a Loon profile/);
  console.log("loon overwrite tests passed");
}

main().catch(error => { console.error(error); process.exit(1); });
