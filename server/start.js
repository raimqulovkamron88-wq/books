// Node versiyasini tekshiradi, keyin serverni ishga tushiradi
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(`\nNode.js ${process.versions.node} juda eski. Node 22.13 yoki yangisini o'rnating: https://nodejs.org\n`);
  process.exit(1);
}
await import('./index.js');
