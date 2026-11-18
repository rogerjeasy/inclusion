# Signed trial bundle (TRI-11)

`buildBundle` signs every manifest (`/bundles/oncology-us.json`) with an ECDSA P-256 / SHA-256 key
held in Cloud KMS (the private key never leaves KMS). Apps embed the public keys from `keys.json`
and refuse a manifest, and therefore a bundle, whose signature does not verify.

**Signed message** (UTF-8, fields joined with `\n`, no trailing newline):

```
inclusion-bundle-manifest-1
{scope}
{version}
{path}
{sha256}
{bytes}
{schemaVersion}
{namedQuery}
{builtAt}
```

**Manifest fields added:** `keyId` (string) and `signature` (base64 of the DER-encoded ECDSA
signature, as Cloud KMS returns it). Web Crypto needs the raw `r||s` (IEEE P1363) form, so the web
converts DER to P1363 before `crypto.subtle.verify`.

- `keys.json`: production public keys (SPKI DER, base64), one per KMS key version.
- `test-keys.json` + `vectors.json`: a throwaway test key and vectors (valid and tampered) that
  every platform must verify identically. The test key is never trusted in a release build.
