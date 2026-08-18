/** @type {import('next').NextConfig} */
const nextConfig = {
  // The vanilla prototype is kept in the repo for reference but is not part of
  // the build. engine/ is NOT excluded: the API route imports engine/core.
  outputFileTracingExcludes: { "*": ["./prototype/**"] },
};

export default nextConfig;
