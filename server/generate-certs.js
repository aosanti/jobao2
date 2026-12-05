const selfsigned = require('selfsigned');
const fs = require('fs');
const path = require('path');

const attrs = [{ name: 'commonName', value: 'localhost' }];
const pems = selfsigned.generate(attrs, { days: 365 });

console.log('Keys in pems:', Object.keys(pems));

if (pems.private) fs.writeFileSync(path.join(__dirname, 'key.pem'), pems.private);
if (pems.cert) fs.writeFileSync(path.join(__dirname, 'cert.pem'), pems.cert);
