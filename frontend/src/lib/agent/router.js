// 意图路由：判断这句话需不需要动工具。规则可解释、可离线，不猜不懂的。
// 多轮上下文：上一轮 Agent 干过什么记在 sessionState（按会话），「再算一个」「那 sin 呢」能接上。

import { calculator, unitConvert, datetime, personaData } from "./tools.js";

// 判断「这句话像不像一个数学计算请求」
const MATH_HINT = /sin|cos|tan|sqrt|log|ln|开方|平方|立方|[0-9]\s*[+\-*/^×÷][^(0-9]*[0-9]|[0-9]+（|[0-9]+\(|百分之?[0-9]+\s*[+*/^×÷]|pi|π|[0-9]+\s*\^\s*[0-9]/i;
// 排除：聊天里偶然出现数字但不是算式（成绩、日期、分数语境交给话题引擎）
const MATH_BLOCK = /考|分[钟数]?|岁|年|月|日|号|楼|块|元|人|次|条|岁半|点了|一点|一点半|之一|第一|唯一|万一期|38分|多少天|多少条/;

const U = "米|厘米|毫米|公里|千米|英里|英尺|英寸|公斤|千克|克|斤|磅|吨|摄氏度|华氏度|开尔文|℃|℉";
const CONVERT_HINT = new RegExp(`((换算|换成|转换为)[^，。]{0,10}(${U}))|([0-9.]+\\s*(${U})\\s*(等于|是|to|=|换成)\\s*(多少|几)?\\s*(${U}))`, "i");

const DATE_HINT = /今天几号|今天几号了|星期几|现在几点|几点了|现在时间|今天日期|距.{0,12}(月|日|号).{0,4}(天)|还有多少天|还有几天/;

const DATA_HINT = /宠物|几级|喂食|几个人格|生成过.{0,3}人格|聊了多久|聊了多少|多少条消息|几条消息|聊过什么|说过什么|记不记得|还记得吗|你记得/;

export function routeIntent(text, lastAgent = null) {
  const t = String(text || "");
  // 1) 显式意图
  if (CONVERT_HINT.test(t)) return { tool: "unit_convert" };
  if (DATE_HINT.test(t)) return { tool: "datetime" };
  if (DATA_HINT.test(t)) return { tool: "persona_data" };
  // 2) 数学：像算式、且不像在聊生活话题
  const looksMath = MATH_HINT.test(t);
  const blocked = MATH_BLOCK.test(t);
  // 有明确算式符号组合时，即使带生活词也算（比如「帮我算 38+24 等于多少」不含被屏蔽词场景）
  if (looksMath && !blocked) return { tool: "calculator" };
  // 「2+3」这种极简式子（聊天里单独成句）
  if (/^[（(]?-?[0-9.]+(\s*[+\-*/^×÷]\s*-?[0-9.()]+)+\s*[)）]?[?？。!！]*$/.test(t.trim())) return { tool: "calculator" };
  // 3) 多轮上下文：上一轮用过某工具，这句话是「再来一次」类
  const followUp = /^(再|也|帮我再|接着|然后|还有)[^，。]{0,6}(算|换算|查一下|算算)|那\s*(sin|cos|tan)/i.test(t) && !/[0-9]/.test(t);
  if (followUp && lastAgent) return { tool: lastAgent.tool, followUp: true };
  return null;
}

export function runTool(tool, text, conn, user) {
  switch (tool) {
    case "calculator":
      return calculator(text);
    case "unit_convert":
      return unitConvert(text);
    case "datetime":
      return datetime(text);
    case "persona_data":
      return personaData(conn, user, text);
    default:
      return { ok: false, error: "未知工具" };
  }
}
