// Tests only: a locally generated Google signing key and signed ID tokens, so the Worker's real verification runs.
export const clientId = 'fixture-client.apps.googleusercontent.com'
export const start = 1_800_000_000_000
const algorithm = { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }
export const google = await crypto.subtle.generateKey(algorithm, true, ['sign', 'verify'])
export const intruder = await crypto.subtle.generateKey(algorithm, true, ['sign', 'verify'])
export const jwks = [{ ...await crypto.subtle.exportKey('jwk', google.publicKey), kid: 'google-1' }]

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const encode = (value: unknown) => base64url(new TextEncoder().encode(JSON.stringify(value)))

export async function token(claims: Record<string, unknown> = {}, key = google.privateKey, header: Record<string, unknown> = {}) {
  const signed = `${encode({ alg: 'RS256', kid: 'google-1', typ: 'JWT', ...header })}.${encode({
    iss: 'https://accounts.google.com', aud: clientId, sub: 'google-sub-1', email: 'ada@example.test', name: 'Ada',
    exp: start / 1000 + 3600, ...claims,
  })}`
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(signed))
  return `${signed}.${base64url(new Uint8Array(signature))}`
}
