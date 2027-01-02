// Run by revision-paper.test.ts as its own program, because the tests load React's server half. Reads the papers
// from a file and prints the HTML of each, as the exam paper and as the marking guide.
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { PrintedPaper } from "../../components/revision/manage/PrintedPaper";

const papers = JSON.parse(readFileSync(process.argv[2], "utf8")) as Omit<Parameters<typeof PrintedPaper>[0], "guide">[];
process.stdout.write(JSON.stringify(papers.map((p) => [false, true].map((guide) => renderToStaticMarkup(<PrintedPaper {...p} guide={guide} />)))));
