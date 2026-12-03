const { buildProvenance } = require('./scripts/build-provenance.cjs');
module.exports = ({ config }) => {
  const diagnostic = process.env.VYDE_ENGINE_DIAGNOSTIC === '1';
  return {
    ...config,
    ...(diagnostic ? {
      name: 'Vyde Engine Diagnostic', scheme: 'vyde-diagnostic',
      android: { ...config.android, package: 'com.vyde.android.diagnostic' },
    } : {}),
    extra: { ...config.extra, engineDiagnostic: diagnostic, buildProvenance: buildProvenance(process.env) },
  };
};
