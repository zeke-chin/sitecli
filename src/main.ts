#!/usr/bin/env bun
import { registry } from "../sites/index.ts";
import { runCli } from "./core/cli.ts";

process.exitCode = await runCli(process.argv.slice(2), registry);
