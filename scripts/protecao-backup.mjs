import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
const win = { windowsHide: true, maxBuffer: 256 * 1024 * 1024, timeout: 240000 };
const magic = Buffer.from('UrnaEstudantil/v1/qdjvmklybhxfpelpvmkz\n');
function protect(input, encrypt) {
  // A entrada e a saída são bytes em memória. O Windows protege o arquivo para o usuário atual.
  const code = `
 $ErrorActionPreference='Stop'
 Add-Type -AssemblyName System.Security
 $stream=New-Object System.IO.MemoryStream
 [Console]::OpenStandardInput().CopyTo($stream)
 $bytes=[Security.Cryptography.ProtectedData]::${encrypt ? 'Protect' : 'Unprotect'}($stream.ToArray(),[Text.Encoding]::UTF8.GetBytes('urna-estudantil-oficial/1'),[Security.Cryptography.DataProtectionScope]::CurrentUser)
 [Console]::OpenStandardOutput().Write($bytes,0,$bytes.Length)`;
  const result = spawnSync(
    join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', code],
    { ...win, input },
  );
  if (result.status !== 0 || !result.stdout.length)
    throw Error(
      'Não foi possível proteger ou abrir a cópia. Confira o perfil do Windows e a integridade do arquivo.',
    );
  return result.stdout;
}
export function seal(archive) {
  return protect(Buffer.concat([magic, archive]), true);
}
export function unseal(blob) {
  const data = protect(blob, false);
  if (!data.subarray(0, magic.length).equals(magic))
    throw Error('Esta cópia não pertence à Urna oficial.');
  return data.subarray(magic.length);
}
