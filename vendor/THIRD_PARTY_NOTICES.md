# Third party notices for the local Excel browser bundle

The application includes `xlsx-populate` 1.21.0 in `xlsx-populate.min.js` for creating password protected Office Open XML workbooks in the browser. The package is MIT licensed; see `xlsx-populate-LICENSE.txt`.

The upstream package declares runtime dependencies on `cfb` (Apache-2.0), `jszip` (MIT or GPL-3.0-or-later; this project uses the MIT option), `sax` (ISC), and `lodash` (MIT). The distributed browser bundle contains their code. The Apache-2.0 license text is included as `CFB-Apache-2.0-LICENSE.txt`. Upstream package sources and license details:

- [xlsx-populate](https://www.npmjs.com/package/xlsx-populate)
- [cfb](https://www.npmjs.com/package/cfb)
- [jszip](https://www.npmjs.com/package/jszip)
- [sax](https://www.npmjs.com/package/sax)
- [lodash](https://www.npmjs.com/package/lodash)

The browser bundle is pinned locally and loaded without a CDN. A runtime dependency `npm audit --omit=dev` using a newly resolved lockfile for `xlsx-populate@1.21.0` reported zero known advisories on 2026-12-12. The exact versions embedded when this historical browser bundle was built were not independently established, so that audit does not prove the bundled code has no known vulnerabilities.
