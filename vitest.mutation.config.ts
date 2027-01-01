import { defineConfig } from "vitest/config";
import { BaseSequencer } from "vitest/node";
import type { TestSpecification } from "vitest/node";
import { env, include, serverForPageTests } from "./vitest.config.ts";

const packages = `${import.meta.dirname}/packages`;

const isPropertySuite = (spec: TestSpecification) => spec.moduleId.includes("/test/properties/");

class SlowPropertySuitesLastSoMutantsFailEarly extends BaseSequencer {
  override async sort(files: TestSpecification[]) {
    // oxlint-disable-next-line unicorn/no-array-sort -- BaseSequencer.sort orders test files and answers a new array; it is not Array#sort.
    const sorted = await super.sort(files);
    return [
      ...sorted.filter((spec) => !isPropertySuite(spec)),
      ...sorted.filter((spec) => isPropertySuite(spec)),
    ];
  }
}

const mutatedSourcesNotTheRealTreeStrykerLinks = [
  { find: /^@reeve\/contract$/u, replacement: `${packages}/contract/src/domain.ts` },
  { find: /^@reeve\/contract\/(?<module>.+)$/u, replacement: `${packages}/contract/src/$1.ts` },
  { find: /^@reeve\/engine$/u, replacement: `${packages}/engine/src/index.ts` },
];

export default defineConfig({
  resolve: { alias: mutatedSourcesNotTheRealTreeStrykerLinks },
  test: {
    env,
    include,
    globalSetup: serverForPageTests,
    exclude:
      process.env.REEVE_MUTATION_PROPERTIES === "0" ? ["packages/engine/test/properties/**"] : [],
    sequence: { sequencer: SlowPropertySuitesLastSoMutantsFailEarly },
  },
});
