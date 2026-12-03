const {test}=require('node:test');
const assert=require('node:assert/strict');
const {buildProvenance}=require('../../artifacts/vyde/scripts/build-provenance.cjs');
const {createLoader}=require('./helpers/load-typescript.cjs');
const {installedBuildIdentity}=createLoader()('domain/build.ts');
const env={GITHUB_SHA:'a'.repeat(40),GITHUB_SERVER_URL:'https://github.com',GITHUB_REPOSITORY:'mugmarp/Vyde',GITHUB_RUN_ID:'123',APK_VARIANT:'release'};
test('Actions identity names exact source, variant and run without exposing other environment values',()=>{
 const result=buildProvenance({...env,SECRET:'never include'});assert.equal(result.sourceCommit,env.GITHUB_SHA);assert.equal(result.runUrl,'https://github.com/mugmarp/Vyde/actions/runs/123');assert.equal(result.variant,'release');assert.equal(JSON.stringify(result).includes('never include'),false);
});
test('development builds and old APK metadata stay explicitly unknown',()=>{
 assert.equal(buildProvenance({}).sourceCommit,null);assert.equal(installedBuildIdentity(undefined).runUrl,null);assert.equal(installedBuildIdentity(null).sourceCommit,null);
});
test('malformed hashes and non-GitHub run links cannot become installed build links',()=>{
 assert.equal(buildProvenance({...env,GITHUB_SHA:'unverified'}).runUrl,null);
 assert.equal(buildProvenance({...env,GITHUB_SERVER_URL:'https://example.com'}).runUrl,null);
 assert.equal(installedBuildIdentity({...buildProvenance(env),runUrl:'https://github.com.evil.test/a/b/actions/runs/1'}).runUrl,null);
 assert.equal(installedBuildIdentity({...buildProvenance(env),runUrl:'javascript:alert(1)'}).runUrl,null);
 assert.equal(installedBuildIdentity(buildProvenance(env)).runUrl,'https://github.com/mugmarp/Vyde/actions/runs/123');
});
test('diagnostic Expo profile has a separate identity; ordinary profile preserves existing configuration',()=>{
 const config={name:'Vyde',scheme:'vyde',android:{package:'com.vyde.android'},extra:{existing:1}};
 const factory=require('../../artifacts/vyde/app.config.js');const previous=process.env.VYDE_ENGINE_DIAGNOSTIC;
 try {delete process.env.VYDE_ENGINE_DIAGNOSTIC;const regular=factory({config});assert.equal(regular.android.package,'com.vyde.android');assert.equal(regular.extra.existing,1);process.env.VYDE_ENGINE_DIAGNOSTIC='1';const diagnostic=factory({config});assert.equal(diagnostic.android.package,'com.vyde.android.diagnostic');assert.equal(diagnostic.extra.engineDiagnostic,true);assert.equal(config.android.package,'com.vyde.android');}
 finally {if(previous===undefined)delete process.env.VYDE_ENGINE_DIAGNOSTIC;else process.env.VYDE_ENGINE_DIAGNOSTIC=previous;}
});
