# P06 private web packaging rehearsal

Use the existing **stopped**, synthetic P01 lab and export `P01_LAB` as its absolute path. Run from this checkout with the project's Node version and `dpkg-deb`. The tool writes only below `$P01_LAB/p06-web`. Do not serve this lab to other people or deploy these trees to any system path. The tool never starts or stops a server. Restart the separate P06 lab server with the printed `webdir` as `--webdir` between phases; never point P06 at P01's diagnostic tree.

```sh
web=tools/p06/lab/web.mjs
node "$web" init
node "$web" backup
# Serve $P01_LAB/p06-web/pristine/web to record the stock baseline.
npm run build:p06
node "$web" audit
node "$web" assemble official
# Serve the printed webdir; test /web/index.html and /web/official/index.html.
```

`init` checks the existing web and server DEBs against the checked-in P01 manifest. It extracts the web DEB without installing it or running maintainer scripts. It does not copy from P01's diagnostic webdir. `backup` independently copies and checks the pristine stock tree; the backup is not the tree to serve.

Only if the real admin browser gate fails with the intact `official/` tree, record what failed and try the fallback:

```sh
npm run build:p06:fallback
node "$web" audit
node "$web" assemble fallback
# Serve the printed webdir; test /web/index.html and /web/stock.html.
```

In the fallback all official asset paths are unchanged. Only the original entry moves from `index.html` to `stock.html`; its bytes are unchanged. The Jelly Town build must match the selected layout. File checks do not establish that the official client can reach the real dashboard, especially with lazy chunks or a configured base URL.

## Restore and same-pin reinstall

```sh
node "$web" restore
# Restart on $P01_LAB/p06-web/restore/web and check stock-only behavior.
node "$web" reinstall
# Restart on $P01_LAB/p06-web/reinstall/web and check stock-only behavior.
node "$web" reapply official # or reapply fallback, with that exact build
# Restart on the printed webdir and repeat the candidate smoke checks.
```

Restore uses the verified backup. Reinstall takes a new package extraction at the **same** web and server pin on its first run. It is not a version upgrade. The [separate forward-migration trial](../UPGRADE.md) uses a second matching package pair and its own seed. Reapply requires the exact prior payload digest and uses the reinstalled stock bytes, not the original pristine copy.

The first candidate of each layout is under `official/web` or `fallback/web`; `reapply` follows the same rule with a `reapply-` prefix. Changed payloads go into siblings named `<stage>-<full payload SHA-256>/web`. Keep the printed path, not an assumed current directory. Existing completed stages are checked against their receipt and expected tree before reuse. Existing incomplete or changed stages fail closed; there is no overwrite, repair or delete command. Do not run packaging commands concurrently or edit their inputs during a run.

## Receipts and distribution hold

Each completed stage has a portable `receipt.json` beside its `web/`. It records package identities and digests, counts, and SHA-256 content-tree digests without machine paths or private values. To reproduce a tree digest, list directories (including empty ones) and regular files below `web/`, excluding `web/` itself. For each path use a JSON array `[relativePosixPath, "d"]` for a directory or `[relativePosixPath, "lowercaseFileSha256"]` for a file. Sort arrays by relative path as UTF-8 bytes, serialize compactly with a newline after each array, then SHA-256 the UTF-8 result. This covers names, types and bytes, not mode, ownership or modification time. Copy receipts for evidence; the command's stdout also includes local paths and is not a portable receipt.

The served payload allowlist is `index.html` plus hashed JS/CSS and `notices.md` under `p06-assets/`. The tool rejects symlinks, unexpected entries and entry resource references outside the allowlist. It checks notice package metadata against the lockfile. No fixture, Workshop, P01 diagnostic file, Vite manifest, package archive or lab receipt is copied into the webdir. The stock notices remain where they were within the stock tree, and the DEB copyright is kept in the private extraction outside the served tree. This is an inventory check, not a full bundle graph, license or browser certification.

**Do not distribute this mixed tree based on these checks.** Preserve the project's MIT notice and third-party notices in any distribution, including applicable license texts and attribution/NOTICE files. For compiled `@jellyfin/sdk` MPL-2.0 code, provide recipients the covered source (including any modifications), its license and instructions to obtain it. For jellyfin-web, review the DEB copyright's GPL terms, preserve notices, include the GPL text, and meet the applicable complete corresponding source requirements for the **exact** distributed build, including Debian packaging/build inputs and scripts as applicable. An upstream repository link, DEB hash or version string is not proof of matching corresponding source. Verify how the combined archive would be conveyed before publication. The tool does not fetch, verify or package corresponding source, grant release clearance, or imply that the two clients may be relicensed as one work.
