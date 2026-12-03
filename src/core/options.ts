import { Option } from "commander";
import { z } from "zod";

export const toKebab = (name: string) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** 从 zod 定义生成命令行选项。必填与取值校验统一交给 zod。 */
export function toOptions(schema: z.ZodObject, exclude: string[] = []): Option[] {
  const json = z.toJSONSchema(schema, { io: "input" });
  const required = new Set(json.required);

  const properties = Object.entries(json.properties ?? {});
  return properties
    .filter(([name]) => !exclude.includes(name))
    .map(([name, prop]) => {
      if (typeof prop === "boolean") throw new Error(`参数 ${name} 的类型不支持`);
      const flag = `--${toKebab(name)}`;
      const notes = [
        prop.description,
        prop.enum && `可选值: ${prop.enum.join(" | ")}`,
        prop.default !== undefined && `默认: ${JSON.stringify(prop.default)}`,
        required.has(name) && "必填",
      ].filter(Boolean);
      const description = notes.join("；");

      switch (prop.type) {
        case "boolean":
          return new Option(flag, description);
        case "string":
          return new Option(`${flag} <value>`, description);
        case "number":
        case "integer":
          return new Option(`${flag} <number>`, description).argParser((v) =>
            v.trim() === "" ? Number.NaN : Number(v),
          );
        case "array":
          return new Option(`${flag} <value>`, `${description}；可重复`).argParser(
            (value: string, previous: string[] | undefined) => [...(previous ?? []), value],
          );
        default:
          throw new Error(`参数 ${name} 的类型不支持: ${JSON.stringify(prop.type)}`);
      }
    });
}
