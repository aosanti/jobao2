const selfsigned = require('selfsigned');
const fs = require('fs');
const path = require('path');

const attrs = [{ name: 'commonName', value: 'localhost' }];
const generateCertificates = async () => {
    const pems = await selfsigned.generate(attrs, { days: 365 });

    if (pems.private) fs.writeFileSync(path.join(__dirname, 'key.pem'), pems.private);
    if (pems.cert) fs.writeFileSync(path.join(__dirname, 'cert.pem'), pems.cert);
};

generateCertificates().catch((error) => {
    console.error('Failed to generate certificates:', error);
    process.exitCode = 1;
});
