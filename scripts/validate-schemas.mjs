import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { readFile, readdir } from 'node:fs/promises';

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
let count = 0;
let failed = false;

for (const [folder, schemaPath] of [
  ['apps', 'schemas/app.schema.json'],
  ['profiles', 'schemas/profile.schema.json'],
]) {
  const schema = JSON.parse(await readFile(schemaPath, 'utf8'));
  const validate = ajv.compile(schema);
  for (const name of (await readdir(folder)).filter((file) => file.endsWith('.json')).sort()) {
    const filePath = `${folder}/${name}`;
    const data = JSON.parse(await readFile(filePath, 'utf8'));
    if (!validate(data)) {
      failed = true;
      console.error(`${filePath}: ${ajv.errorsText(validate.errors, { separator: '\n' })}`);
    }
    count += 1;
  }
}

if (failed) process.exitCode = 1;
else console.log(`JSON schemas passed for ${count} catalog and profile files.`);
