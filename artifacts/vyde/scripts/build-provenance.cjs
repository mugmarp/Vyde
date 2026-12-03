/** Build metadata supplied by Actions; never inspect Git or credentials at runtime. */
function buildProvenance(env) {
  const sourceCommit = /^[a-f0-9]{40}$/i.test(env.GITHUB_SHA ?? '') ? env.GITHUB_SHA.toLowerCase() : null;
  const repository = /^[\w.-]+\/[\w.-]+$/.test(env.GITHUB_REPOSITORY ?? '') ? env.GITHUB_REPOSITORY : null;
  const runId = /^\d+$/.test(env.GITHUB_RUN_ID ?? '') ? env.GITHUB_RUN_ID : null;
  const runUrl = sourceCommit && repository && runId && env.GITHUB_SERVER_URL === 'https://github.com'
    ? `https://github.com/${repository}/actions/runs/${runId}` : null;
  return { sourceCommit, runUrl, variant: ['debug', 'release'].includes(env.APK_VARIANT) ? env.APK_VARIANT : null };
}
module.exports = { buildProvenance };
