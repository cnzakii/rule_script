const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

function loadScript({ argumentsValue = {}, optionsValue = {}, producedProxies = [] } = {}) {
  const script = fs.readFileSync(path.join(__dirname, "..", "rule", "mihomo", "overwrite.js"), "utf8");
  const context = {
    console,
    $arguments: argumentsValue,
    $options: optionsValue,
    produceArtifact: async (request) => {
      context.produceArtifactRequests.push(request);
      return producedProxies;
    },
    ProxyUtils: {
      yaml: {
        safeLoad: (content) => JSON.parse(content),
        safeDump: (value) => JSON.stringify(value),
      },
    },
    produceArtifactRequests: [],
  };
  vm.createContext(context);
  vm.runInContext(`${script}\nthis.__main = main; this.__operator = operator;`, context);
  return context;
}

async function testPreservesDnsAndReplacesNodes() {
  const producedProxies = [
    { name: "Mix HK 01", type: "ss" },
  ];
  const context = loadScript({
    optionsValue: { nodeSourceName: "Mix-Landing" },
    producedProxies,
  });
  const input = {
    hosts: { "node.example.com": "entry.example.com" },
    dns: { enable: true, preserved: ["official-dns-placeholder"] },
    sniffer: { enable: true },
    proxies: [{ name: "Official HK 01", type: "ss" }],
  };

  const output = await context.__main(input);

  assert.deepStrictEqual(output.hosts, { "node.example.com": "entry.example.com" });
  assert.deepStrictEqual(output.dns, { enable: true, preserved: ["official-dns-placeholder"] });
  assert.deepStrictEqual(output.sniffer, { enable: true });
  assert.deepStrictEqual(output.proxies, producedProxies);
  assert.strictEqual(context.produceArtifactRequests[0].type, "collection");
  assert.strictEqual(context.produceArtifactRequests[0].name, "Mix-Landing");
  assert.strictEqual(context.produceArtifactRequests[0].platform, "mihomo");
  assert.strictEqual(context.produceArtifactRequests[0].produceType, "internal");
  assert.strictEqual(output["rule-providers"].github.proxy, "代理选择");
  assert.strictEqual(output["rule-providers"]["google-gemini"].proxy, "代理选择");
  assert.ok(output.rules.indexOf("RULE-SET,google-gemini,Gemini") < output.rules.indexOf("RULE-SET,google,Google"));
  assert.ok(output.rules.includes("RULE-SET,github,GitHub"));
  assert.ok(output.rules.includes("RULE-SET,discord,Discord"));
  assert.ok(output.rules.includes("RULE-SET,biliintl,Bilibili"));
  assert.ok(output.rules.includes("RULE-SET,bilibili-not-cn,Bilibili"));
  assert.ok(!output.rules.includes("RULE-SET,bilibili,Bilibili"));
  assert.strictEqual(output["rule-providers"]["media-ip"], undefined);
  assert.ok(!output.rules.some(rule => rule.startsWith("RULE-SET,media-ip,")));
  for (const rule of output.rules) {
    if (!rule.startsWith("RULE-SET,")) continue;
    const providerName = rule.split(",")[1];
    assert.ok(output["rule-providers"][providerName], `undefined rule-provider referenced by rule: ${rule}`);
  }
  const cnIpRule = output.rules.find(rule => rule.startsWith("RULE-SET,cn-ip,"));
  assert.strictEqual(cnIpRule, "RULE-SET,cn-ip,国内网站");
  assert.ok(output.rules.indexOf(cnIpRule) < output.rules.indexOf("MATCH,Final"));
  assert.ok(output.rules.indexOf("RULE-SET,proxy,代理选择") >= 0);
  assert.ok(output.rules.indexOf("RULE-SET,proxy,代理选择") < output.rules.indexOf(cnIpRule));
  assert.ok(!output.rules.includes("RULE-SET,proxy,Final"));
  assert.strictEqual(output["proxy-groups"].find(group => group.name === "Final").proxies[0], "DIRECT");
  assert.strictEqual(output["proxy-groups"].find(group => group.name === "游戏下载").proxies[0], "DIRECT");
  assert.strictEqual(output["proxy-groups"].find(group => group.name === "Steam").proxies[0], "DIRECT");
  assert.strictEqual(output["proxy-groups"].find(group => group.name === "游戏").proxies[0], "DIRECT");
  assert.ok(output.rules.includes("AND,((NETWORK,UDP),(DST-PORT,3478)),DIRECT"));
  assert.ok(output.rules.indexOf("DOMAIN-SUFFIX,steamcontent.com,游戏下载") < output.rules.indexOf("RULE-SET,steam,Steam"));
  assert.ok(output.rules.indexOf("RULE-SET,game-download,游戏下载") < output.rules.indexOf("RULE-SET,games,游戏"));
  assert.ok(output.rules.indexOf("RULE-SET,steam-cn,游戏下载") < output.rules.indexOf("RULE-SET,steam,Steam"));
}

async function testCanPreserveGroupsAndRules() {
  const existingGroups = [{ name: "Official Group", type: "select", proxies: ["DIRECT"] }];
  const existingProviders = { official: { type: "http", url: "https://official.example/rule.mrs" } };
  const existingRules = ["MATCH,Official"];
  const context = loadScript({
    optionsValue: {
      nodeSourceName: "Mix-Landing",
      groupsMode: "preserve",
      rulesMode: "preserve",
    },
    producedProxies: [{ name: "Mix HK 01", type: "ss" }],
  });

  const output = await context.__main({
    "proxy-groups": existingGroups,
    "rule-providers": existingProviders,
    rules: existingRules,
  });

  assert.strictEqual(output["proxy-groups"], existingGroups);
  assert.strictEqual(output["rule-providers"], existingProviders);
  assert.strictEqual(output.rules, existingRules);
}

async function testFullMediaModeAddsOptionalMedia() {
  const context = loadScript({
    optionsValue: { nodeSourceName: "Mix-Landing", mediaMode: "full" },
    producedProxies: [{ name: "Mix HK 01", type: "ss" }],
  });

  const output = await context.__main({});

  assert.ok(output.rules.includes("RULE-SET,disney,Disney"));
  assert.ok(output.rules.includes("RULE-SET,max,Max"));
  assert.ok(output.rules.includes("RULE-SET,primevideo,PrimeVideo"));
  assert.ok(output.rules.includes("RULE-SET,appletv,AppleTV"));
  assert.strictEqual(output["rule-providers"].disney.proxy, "代理选择");
  assert.strictEqual(output["rule-providers"].max.proxy, "代理选择");
}

async function testOperatorTransformsNormalFileContent() {
  const producedProxies = [
    { name: "Mix SG 01", type: "ss" },
  ];
  const context = loadScript({
    argumentsValue: { nodeSourceName: "Mix-Landing" },
    producedProxies,
  });
  const inputConfig = {
    hosts: {
      "hk-node.example.com": "hk-entry.example.com",
      "other-node.example.com": "other-entry.example.com",
    },
    dns: { enable: true, "use-hosts": true, preserved: ["official-dns-placeholder"] },
    proxies: [{ name: "Official SG 01", type: "ss" }],
  };

  const output = await context.__operator({
    $content: JSON.stringify(inputConfig),
    $files: [JSON.stringify(inputConfig)],
    $options: {},
    $file: { type: "file", name: "Mihomo" },
  });
  const outputConfig = JSON.parse(output.$content);

  assert.deepStrictEqual(outputConfig.hosts, inputConfig.hosts);
  assert.deepStrictEqual(outputConfig.dns, inputConfig.dns);
  assert.deepStrictEqual(outputConfig.proxies, producedProxies);
  assert.ok(outputConfig["rule-providers"].github);
  assert.ok(outputConfig.rules.includes("RULE-SET,github,GitHub"));
  assert.strictEqual(context.produceArtifactRequests[0].name, "Mix-Landing");
}

async function testCustomDnsIsOpenClashSafeAndGeoSiteFree() {
  const context = loadScript({
    optionsValue: { nodeSourceName: "Mix-Landing", dnsMode: "custom", coreMode: "custom" },
    producedProxies: [{ name: "Mix HK 01", type: "ss" }],
  });

  const output = await context.__main({});
  const dnsJson = JSON.stringify(output.dns);

  assert.strictEqual(output.dns["use-hosts"], true);
  assert.strictEqual(output.dns["prefer-h3"], false);
  assert.strictEqual(output.dns["respect-rules"], true);
  assert.strictEqual(output.dns["fake-ip-filter-mode"], undefined);
  assert.ok(!/geosite/i.test(dnsJson), "custom DNS must not depend on GeoSite.dat");
  assert.ok(output.dns["fake-ip-filter"].includes("rule-set:private"));
  assert.ok(output.dns["fake-ip-filter"].includes("rule-set:cn"));
  assert.ok(output.dns["fake-ip-filter"].includes("+.steamcontent.com"));
  assert.ok(output.dns["fake-ip-filter"].includes("+.steamserver.net"));
  for (const entry of output.dns["fake-ip-filter"]) {
    if (entry.startsWith("rule-set:")) continue;
    for (const label of entry.replace(/^\+\./, "").split(".")) {
      assert.ok(!label.includes("*") || label === "*", `invalid wildcard label in fake-ip-filter: ${entry}`);
    }
  }
  assert.ok(output.dns["nameserver-policy"]["rule-set:private,cn"]);
  assert.ok(!output.dns["proxy-server-nameserver"].some(s => s.includes("127.0.0.1")));
  assert.strictEqual(output["find-process-mode"], "off");
  const hkGroup = output["proxy-groups"].find(group => group.name === "香港");
  assert.strictEqual(hkGroup.lazy, true);

  // When rulesMode=preserve, custom DNS must not reference undefined custom rule-sets
  const preserveCtx = loadScript({
    optionsValue: { dnsMode: "custom", rulesMode: "preserve", extraFakeIpFilter: "+.example.org, test.example.net, +.example.org" },
  });
  const preserveOut = await preserveCtx.__main({ proxies: [{ name: "Mix HK 01", type: "ss" }] });
  assert.ok(!preserveOut.dns["fake-ip-filter"].some(item => item.startsWith("rule-set:")));
  assert.strictEqual(preserveOut.dns["nameserver-policy"], undefined);
  assert.ok(preserveOut.dns["fake-ip-filter"].includes("+.example.org"));
  assert.ok(preserveOut.dns["fake-ip-filter"].includes("test.example.net"));
  // extraDirectDomains & extraDirectIps prepend DIRECT rules and auto-append to fake-ip-filter
  const directCtx = loadScript({
    optionsValue: {
      dnsMode: "custom",
      extraDirectDomains: "private.example.com, +.corp.example.org",
      extraDirectIps: "198.51.100.10, 2001:db8::1",
    },
    producedProxies: [{ name: "Mix HK 01", type: "ss" }],
  });
  const directOut = await directCtx.__main({});
  assert.strictEqual(directOut.rules[0], "DOMAIN-SUFFIX,private.example.com,DIRECT");
  assert.strictEqual(directOut.rules[1], "DOMAIN-SUFFIX,corp.example.org,DIRECT");
  assert.strictEqual(directOut.rules[2], "IP-CIDR,198.51.100.10/32,DIRECT,no-resolve");
  assert.strictEqual(directOut.rules[3], "IP-CIDR6,2001:db8::1/128,DIRECT,no-resolve");
  assert.ok(directOut.dns["fake-ip-filter"].includes("+.private.example.com"));
  assert.ok(directOut.dns["fake-ip-filter"].includes("+.corp.example.org"));
}

async function main() {
  await testPreservesDnsAndReplacesNodes();
  await testCanPreserveGroupsAndRules();
  await testFullMediaModeAddsOptionalMedia();
  await testOperatorTransformsNormalFileContent();
  await testCustomDnsIsOpenClashSafeAndGeoSiteFree();
  console.log("mihomo overwrite tests passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
