/**
 * NoPayPDF - QPDF WebAssembly Client
 * Permissive (ISC / Apache 2.0) Client-Side PDF Operations:
 * AES-256 / AES-128 / RC4-128 Encryption, Granular Permissions, Decryption,
 * Encryption Inspection & Lossless Stream Optimization
 */

(function (window) {
    'use strict';

    let cachedWasmBinary = null;
    let initPromise = null;

    const QPDFClient = {
        /**
         * Initialize the QPDF WebAssembly module and cache binary in memory
         * @param {Function} [onProgress] Optional callback for loading messages
         */
        async init(onProgress) {
            if (cachedWasmBinary && window.Module) {
                return;
            }

            if (!initPromise) {
                initPromise = (async () => {
                    if (onProgress) onProgress('Loading WebAssembly engine...');

                    if (!cachedWasmBinary) {
                        const response = await fetch('/assets/vendor/qpdf/qpdf.wasm');
                        if (!response.ok) {
                            throw new Error(`Failed to load qpdf.wasm: HTTP ${response.status}`);
                        }
                        cachedWasmBinary = await response.arrayBuffer();
                    }

                    if (typeof window.Module !== 'function') {
                        throw new Error('QPDF Emscripten factory (window.Module) is not loaded.');
                    }

                    if (onProgress) onProgress('WebAssembly engine ready.');
                })().catch((err) => {
                    initPromise = null;
                    throw err;
                });
            }

            return initPromise;
        },

        /**
         * Run a QPDF command inside an isolated Emscripten instance
         * @param {ArrayBuffer|Uint8Array} inputBytes PDF bytes
         * @param {Array<string>|Function} argsOrBuilder Command arguments or (inPath, outPath) => args
         * @param {Object} [options]
         * @returns {Promise<{ok: boolean, exitCode: number, outputBytes: ArrayBuffer|null, stdout: string, stderr: string}>}
         */
        async run(inputBytes, argsOrBuilder, options = {}) {
            await this.init();

            const stdoutLines = [];
            const stderrLines = [];
            let exitCode = 0;

            // qpdf.js binds oa = console.log.bind(console) and r = console.error.bind(console)
            // synchronously inside window.Module(). Capture both safely in try/finally so /dev/stdout
            // and /dev/stderr route cleanly into stdoutLines/stderrLines without console noise.
            const origConsoleLog = console.log;
            const origConsoleError = console.error;
            let mod;
            console.log = (...args) => {
                const line = args.map(a => String(a ?? '')).join(' ');
                stdoutLines.push(line);
                if (!options.quiet) {
                    origConsoleLog.apply(console, args);
                }
            };
            console.error = (...args) => {
                const line = args.map(a => String(a ?? '')).join(' ');
                stderrLines.push(line);
                if (!options.quiet && !line.includes('invalid password')) {
                    origConsoleError.apply(console, args);
                }
            };
            try {
                mod = await window.Module({
                    wasmBinary: cachedWasmBinary.slice(0),
                    locateFile: (p) => (p.endsWith('.wasm') ? '/assets/vendor/qpdf/qpdf.wasm' : '/assets/vendor/qpdf/' + p),
                    print: (text) => stdoutLines.push(String(text ?? '')),
                    printErr: (text) => stderrLines.push(String(text ?? '')),
                });
            } finally {
                console.log = origConsoleLog;
                console.error = origConsoleError;
            }

            const inPath = '/in.pdf';
            const outPath = '/out.pdf';

            const uint8Input = inputBytes instanceof Uint8Array ? inputBytes : new Uint8Array(inputBytes);
            mod.FS.writeFile(inPath, uint8Input);

            let args = [];
            if (typeof argsOrBuilder === 'function') {
                args = argsOrBuilder(inPath, outPath);
            } else if (Array.isArray(argsOrBuilder)) {
                args = argsOrBuilder;
            }

            try {
                const callRet = mod.callMain(args);
                if (typeof callRet === 'number') {
                    exitCode = callRet;
                }
            } catch (err) {
                if (err && (typeof err.status === 'number' || err.name === 'ExitStatus')) {
                    exitCode = err.status ?? 0;
                } else {
                    console.error('QPDF execution exception:', err);
                    throw err;
                }
            }

            let outputBytes = null;
            try {
                const rawOutput = mod.FS.readFile(outPath);
                if (rawOutput && rawOutput.length > 0) {
                    outputBytes = new Uint8Array(rawOutput).buffer;
                }
            } catch (e) {
                // outPath may not exist if command only inspected file
            }

            try { mod.FS.unlink(inPath); } catch (e) {}
            try { mod.FS.unlink(outPath); } catch (e) {}

            return {
                ok: exitCode === 0 || exitCode === 3,
                exitCode,
                outputBytes,
                stdout: stdoutLines.join('\n'),
                stderr: stderrLines.join('\n'),
            };
        },

        /**
         * Check password and encryption status of a PDF using `qpdf --requires-password`
         * Exit codes: 2 = Not encrypted, 3 = Owner-restricted/unlocked, 0 = Locked (user password required)
         */
        async checkPasswordStatus(inputBytes, password = '') {
            const args = [];
            if (password) {
                args.push(`--password=${password}`);
            }
            args.push('--requires-password', '/in.pdf');

            const res = await this.run(inputBytes, args, { quiet: true });

            if (/invalid password/i.test(res.stderr || '')) {
                return { encrypted: true, unlocked: false, exitCode: 0 };
            }
            if (res.exitCode === 3) {
                return { encrypted: true, unlocked: true, exitCode: 3 };
            }
            if (res.exitCode === 2) {
                if ((res.stderr || '').trim().length > 0) {
                    throw new Error(res.stderr);
                }
                return { encrypted: false, unlocked: true, exitCode: 2 };
            }
            if (res.exitCode === 0) {
                return { encrypted: true, unlocked: false, exitCode: 0 };
            }

            throw new Error(res.stderr || `Could not inspect PDF security (code ${res.exitCode}).`);
        },

        /**
         * Inspect detailed PDF encryption restrictions using `qpdf --show-encryption`
         */
        async getEncryptionInfo(inputBytes, password = '') {
            const args = [];
            if (password) {
                args.push(`--password=${password}`);
            }
            args.push('--show-encryption', '/in.pdf');

            const res = await this.run(inputBytes, args, { quiet: true });
            const out = res.stdout || '';
            const notEncrypted = /file is not encrypted/i.test(out);

            const hasAllow = (labelRegex) => {
                const line = out.split('\n').find(l => labelRegex.test(l));
                if (!line) return true;
                return !/not allowed/i.test(line);
            };

            const restrictionsRemoved = [];
            if (!notEncrypted) {
                if (password) restrictionsRemoved.push('Open Password');
                if (!hasAllow(/print high resolution/i)) restrictionsRemoved.push('High-Res Print');
                if (!hasAllow(/print low resolution/i)) restrictionsRemoved.push('Low-Res Print');
                if (!hasAllow(/extract for any purpose/i)) restrictionsRemoved.push('Copy / Extract');
                if (!hasAllow(/modify forms/i)) restrictionsRemoved.push('Fill Forms');
                if (!hasAllow(/modify annotations/i)) restrictionsRemoved.push('Annotations');
                if (!hasAllow(/modify document assembly/i)) restrictionsRemoved.push('Page Assembly');
                if (!hasAllow(/modify other/i)) restrictionsRemoved.push('Modify Content');
                if (restrictionsRemoved.length === 0) restrictionsRemoved.push('Owner Restrictions');
            }

            const methodMatch = out.match(/stream encryption method:\s*([^\n]+)/i);
            return {
                encrypted: !notEncrypted,
                encryptionMethod: methodMatch ? methodMatch[1].trim() : '',
                raw: out,
                restrictionsRemoved,
            };
        },

        /**
         * Encrypt PDF using AES-256, AES-128, or RC4-128 and granular permission flags
         */
        async encryptPdf(inputBytes, options = {}) {
            const userPassword = options.userPassword ?? '';
            let ownerPassword = options.ownerPassword ? options.ownerPassword.trim() : '';

            if (!ownerPassword) {
                const rand = new Uint8Array(12);
                window.crypto.getRandomValues(rand);
                ownerPassword = Array.from(rand, (b) => b.toString(16).padStart(2, '0')).join('');
            }

            const level = options.encryptionLevel || 'aes-256';
            const is128 = level === 'aes-128' || level === 'rc4-128';
            const keyLen = is128 ? '128' : '256';

            // Derive granular flags cleanly (support both granular booleans and legacy fields)
            let printOpt = options.allowPrint || 'full';
            if (options.allowPrintHigh !== undefined || options.allowPrintLow !== undefined) {
                if (options.allowPrintHigh) printOpt = 'full';
                else if (options.allowPrintLow) printOpt = 'low';
                else printOpt = 'none';
            }

            const allowExtract = options.allowExtract !== false ? 'y' : 'n';

            let allowForm = options.allowForm;
            let allowAnnotate = options.allowAnnotate;
            let allowAssemble = options.allowAssemble;
            let allowModifyOther = options.allowModifyOther;

            if (
                allowForm === undefined
                && allowAnnotate === undefined
                && allowAssemble === undefined
                && allowModifyOther === undefined
            ) {
                const legacyMod = options.allowModify || 'all';
                if (legacyMod === 'none') {
                    allowForm = false;
                    allowAnnotate = false;
                    allowAssemble = false;
                    allowModifyOther = false;
                } else if (legacyMod === 'annotate') {
                    allowForm = true;
                    allowAnnotate = true;
                    allowAssemble = false;
                    allowModifyOther = false;
                } else {
                    allowForm = true;
                    allowAnnotate = true;
                    allowAssemble = true;
                    allowModifyOther = true;
                }
            }

            const args = (inPath, outPath) => {
                const cmd = [inPath];
                if (level === 'rc4-128') {
                    cmd.push('--allow-weak-crypto');
                }
                cmd.push('--encrypt', userPassword, ownerPassword, keyLen);
                if (level === 'aes-128') {
                    cmd.push('--use-aes=y');
                } else if (level === 'rc4-128') {
                    cmd.push('--use-aes=n');
                }
                cmd.push(
                    `--print=${printOpt}`,
                    `--extract=${allowExtract}`,
                    `--form=${allowForm !== false ? 'y' : 'n'}`,
                    `--annotate=${allowAnnotate !== false ? 'y' : 'n'}`,
                    `--assemble=${allowAssemble !== false ? 'y' : 'n'}`,
                    `--modify-other=${allowModifyOther !== false ? 'y' : 'n'}`,
                    '--',
                    outPath
                );
                return cmd;
            };

            const res = await this.run(inputBytes, args, { quiet: true });
            if (!res.ok || !res.outputBytes) {
                throw new Error(res.stderr || 'Encryption failed: no output document generated.');
            }

            return {
                outputBytes: res.outputBytes,
                ownerPassword,
            };
        },

        /**
         * Decrypt PDF or remove password and restrictions
         */
        async decryptPdf(inputBytes, password = '') {
            const args = (inPath, outPath) => [
                `--password=${password}`,
                '--decrypt',
                inPath,
                outPath,
            ];

            const res = await this.run(inputBytes, args, { quiet: true });

            if (!res.ok || !res.outputBytes) {
                const combined = (res.stderr + '\n' + res.stdout).toLowerCase();
                if (combined.includes('invalid password')) {
                    throw new Error('Incorrect password. Please verify the password and try again.');
                }
                if (combined.includes('damaged') || combined.includes('damaged pdf') || combined.includes('expected') || combined.includes('header')) {
                    throw new Error('The selected file appears to be corrupted or is not a valid PDF document.');
                }
                if (combined.includes('password') && Boolean(password)) {
                    throw new Error('Incorrect password. Please verify the password and try again.');
                }
                throw new Error(res.stderr || res.stdout || 'Decryption failed: invalid or corrupt document.');
            }

            return {
                outputBytes: res.outputBytes,
            };
        },

        /**
         * Lossless structural optimization (without re-compressing JPEGs)
         */
        async optimizeLossless(inputBytes) {
            const args = (inPath, outPath) => [
                '--compress-streams=y',
                '--recompress-flate',
                '--compression-level=9',
                '--object-streams=generate',
                '--optimize-images',
                inPath,
                outPath,
            ];

            const res = await this.run(inputBytes, args, { quiet: true });
            if (!res.ok || !res.outputBytes) {
                throw new Error(res.stderr || 'Lossless optimization failed.');
            }

            return {
                outputBytes: res.outputBytes,
            };
        },

        /**
         * Run structural diagnostics via `qpdf --check` without triggering unhandled noise.
         */
        async checkPdf(inputBytes, password = '') {
            const args = [];
            if (password) args.push(`--password=${password}`);
            args.push('--check', '/in.pdf');

            const res = await this.run(inputBytes, args, { quiet: true });
            return {
                ok: res.ok,
                exitCode: res.exitCode,
                stdout: res.stdout || '',
                stderr: res.stderr || '',
            };
        },

        /**
         * Rebuild / recover PDF xref tables, object tables, and streams via qpdf-wasm.
         */
        async repairPdf(inputBytes) {
            const res = await this.run(
                inputBytes,
                (inPath, outPath) => [inPath, outPath],
                { quiet: true }
            );
            return {
                ok: (res.exitCode === 0 || res.exitCode === 3) && Boolean(res.outputBytes),
                exitCode: res.exitCode,
                outputBytes: res.outputBytes,
                stdout: res.stdout || '',
                stderr: res.stderr || '',
            };
        },
    };

    window.QPDFClient = QPDFClient;
})(window);
