# Dify 节点 YAML 模板（v0.7.0+ 精确版）

> 提供 Dify 1.16.1 / schema `0.7.0` 常见节点的精确 YAML 模板。完整可导入样例见 [example-simple-workflow.yml](./example-simple-workflow.yml)，字段级硬约束见 [../dify-dsl-compatibility.md](../dify-dsl-compatibility.md)。
> 节点信封缺字段（`height` / `width` / `positionAbsolute` / `sourcePosition` / `targetPosition` / `type: custom`）或使用旧版 0.1.x 格式都会导致导入失败。

---

## 通用结构（节点信封）

每个节点都是 `graph.nodes[]` 中的一个对象，顶层字段（不在 `data` 内）必须包含：

```yaml
- data:
    title: <节点标题>
    desc: ''
    type: <节点类型>                    # 具体类型在 data.type
    # ... 节点类型特定字段 ...
  height: 90                            # 节点显示高度（必需）
  width: 244                            # 节点显示宽度（必需）
  id: '1723619551968'                   # 13 位毫秒时间戳字符串（必需）
  position: { x: 80, y: 280 }           # 画布坐标
  positionAbsolute: { x: 80, y: 280 }   # 必须与 position 一致
  selected: false
  sourcePosition: right                 # 必需
  targetPosition: left                  # 必需
  type: custom                          # 必需（伪节点例外，见 §14 / §18）
  zIndex: 0
```

- 顶层 `type` 除迭代伪节点（`custom-iteration-start`）与注释节点（`custom-note`）外永远为 `custom`
- 节点 ID 必须是数字时间戳字符串，禁止 snake_case 语义 ID
- `positionAbsolute`：顶层节点 = `position`；迭代子节点 = 父容器 `position` + 相对 `position`

---

## 1. start（开始节点）

`mode` 为 `workflow` / `advanced-chat` 时必须有 start 节点；使用 `trigger-*` 时不再有 start。

```yaml
- data:
    desc: ''
    selected: false
    title: 开始
    type: start
    variables:
    - default: ''
      hint: ''
      label: 用户输入
      options: []
      placeholder: ''
      required: true
      type: text-input
      variable: query
  height: 109
  id: '1723619551968'
  position: { x: 30, y: 245 }
  positionAbsolute: { x: 30, y: 245 }
  selected: false
  sourcePosition: right
  targetPosition: left
  type: custom
  width: 242
```

> 文件类型变量额外包含 `allowed_file_types`、`allowed_file_extensions`、`allowed_file_upload_methods`；`select` 类型必须在 `options` 给出选项。start 的 `variables[].variable` 即输出变量，可用 `{{#sys.query#}}` / `{{#<start_id>.<var>#}}` 引用。

---

## 2. end（结束节点）

`mode: workflow` 必须有 end 节点。

```yaml
- data:
    desc: ''
    outputs:                          # 数组形式
    - value_selector:
      - '1723619551969'               # 上游节点 ID
      - text                          # 上游变量名
      value_type: string
      variable: result                # 输出变量名
    selected: false
    title: 结束
    type: end
  height: 90
  id: '1723619551970'
  position: { x: 1500, y: 245 }
  positionAbsolute: { x: 1500, y: 245 }
  selected: false
  sourcePosition: right
  targetPosition: left
  type: custom
  width: 244
```

---

## 3. llm（LLM 节点）

```yaml
- data:
    context:
      enabled: false
      variable_selector: []
    desc: ''
    model:
      completion_params:
        temperature: 0
      mode: chat
      name: gpt-4o-mini
      provider: openai                # openai / langgenius/openai/openai / langgenius/deepseek/deepseek
    prompt_template:
    - id: 8ce6e1ad-faa1-4382-8725-968ec205c14e   # 必须：每条消息 UUID
      role: system
      text: |
        你是严谨的助手。基于上下文回答用户问题。
    - id: b4404642-a757-4069-8047-2c8ae809ec8a
      role: user
      text: |
        上下文：{{#1723619551969.result#}}
        问题：{{#sys.query#}}
    reasoning_format: separated
    selected: false
    structured_output_enabled: true
    title: LLM
    type: llm
    variables: []
    vision:
      enabled: false
  height: 98
  id: '1723619551968'
  position: { x: 600, y: 200 }
  positionAbsolute: { x: 600, y: 200 }
  selected: false
  sourcePosition: right
  targetPosition: left
  type: custom
  width: 244
```

- 内置输出：`text`、`usage`、`finish_reason`
- 内置 OpenAI：`provider: openai`；marketplace 插件：`provider: langgenius/<plugin>/<sub>`，并同步在顶层 `dependencies` 声明
- 禁止在 DSL 中硬编码 API Key

---

## 4. if-else（条件判断）

```yaml
- data:
    cases:
    - case_id: 'true'                  # 边 sourceHandle 必须为 'true'（字符串）
      conditions:
      - comparison_operator: not-empty
        id: 7b4e4c2a-2f7e-4f3b-9c1d-5a6b7c8d9e0f
        value: ''
        varType: string
        variable_selector:
        - '1723619551968'
        - text
      id: 'true'
      logical_operator: and
    conditions:                        # cases 外兼容字段（复制一份）
    - comparison_operator: not-empty
      id: 7b4e4c2a-2f7e-4f3b-9c1d-5a6b7c8d9e0f
      value: ''
      varType: string
      variable_selector:
      - '1723619551968'
      - text
    desc: ''
    logical_operator: and
    selected: false
    title: 条件分支
    type: if-else
  height: 126
  id: '1723619551968'
  position: { x: 400, y: 200 }
  positionAbsolute: { x: 400, y: 200 }
  selected: false
  sourcePosition: right
  targetPosition: left
  type: custom
  width: 244
```

- 第 1 个 case 的 `case_id` 为 `'true'`；多分支时第 2 个及以后为 UUID；兜底分支不在 cases 中，边 `sourceHandle: 'false'`（`'true'` / `'false'` 必须加引号）
- 边 `sourceHandle` 必须严格等于 `case_id`；布尔 / 枚举比较用 `comparison_operator: is`

---

## 5. code（代码执行）

```yaml
- data:
    code: |
      def main(arg1: str) -> dict:
          return {"result": arg1.upper()}
    code_language: python3             # python3（推荐）/ javascript
    desc: ''
    outputs:                           # 字典形式（不是数组）
      result:
        children: null                 # 必须 null，禁止 {}
        type: string
    selected: false
    title: 代码执行
    type: code
    variables:
    - value_selector:
      - '1723619551968'
      - query
      variable: arg1                   # 必须与 main() 形参名逐字一致
  height: 54
  id: '1723619551968'
  position: { x: 800, y: 200 }
  positionAbsolute: { x: 800, y: 200 }
  selected: false
  sourcePosition: right
  targetPosition: left
  type: custom
  width: 244
```

- `code` 必须用 YAML 块标量 `|`
- `variables[*].variable` ≡ `main()` 形参名；所有 inputs 必须在函数体中引用
- `outputs` 为字典且 `children: null`，缩进比 `outputs:` 深 2 格；`main` 返回字典顶层 key 与 outputs 声明一致
- 完整契约见 [../dify-dsl-compatibility.md §10](../dify-dsl-compatibility.md)

---

## 6. template-transform（模板转换）

```yaml
- data:
    desc: ''
    selected: false
    template: |
      你的问题 {{ arg1 }} 不属于相关内容，请重新提问。
    title: 模板转换
    type: template-transform
    variables:
    - value_selector:
      - '1723619551968'
      - query
      variable: arg1
  height: 54
  id: '1723619551968'
  position: { x: 400, y: 200 }
  positionAbsolute: { x: 400, y: 200 }
  selected: false
  sourcePosition: right
  targetPosition: left
  type: custom
  width: 244
```

> `template` 中 `{{ var }}` 用裸变量名（不加 `#`），变量名来自 `variables[].variable`。

---

## 7. variable-aggregator（变量聚合器）

```yaml
- data:
    output_type: string                # 或 array[string] / object
    selected: false
    title: 变量聚合
    type: variable-aggregator
    variables:
    - - '1723619551968'                # 简化形式：[[node_id, var_name], ...]
      - text
    - - '1723619551969'
      - text
  height: 139
  id: '1723619551970'
  position: { x: 1000, y: 200 }
  positionAbsolute: { x: 1000, y: 200 }
  selected: false
  sourcePosition: right
  targetPosition: left
  type: custom
  width: 244
```

带别名的复杂形式：

```yaml
    variables:
    - value_selector: ['1723619551968', 'text']
      type: string
      name: branch_a_text
```

> 并行分支的汇聚节点必须是 `variable-aggregator`；其输出接 iteration 前必须再经 code 展平（见 [../dify-dsl-compatibility.md §9](../dify-dsl-compatibility.md)）。

---

## 8. document-extractor（文档解析）

```yaml
- data:
    desc: ''
    selected: false
    title: 文档提取
    type: document-extractor
    variable_selector:
    - sys
    - files
  height: 90
  id: '1723619551968'
  position: { x: 400, y: 200 }
  positionAbsolute: { x: 400, y: 200 }
  selected: false
  sourcePosition: right
  targetPosition: left
  type: custom
  width: 244
```

内置输出：`text`。

---

## 9. knowledge-retrieval（知识检索）

```yaml
- data:
    dataset_ids:
    - "<dataset_id>"                   # 替换为真实知识库 ID
    multiple_retrieval_config:
      reranking_enable: true
      reranking_mode: reranking_model
      reranking_model:
        model: qwen3-rerank
        provider: langgenius/tongyi/tongyi
      score_threshold: null
      top_k: 4
      weights: null
    query_attachment_selector: []
    query_variable_selector:
    - '1723619551968'
    - query
    retrieval_mode: multiple
    selected: false
    title: 知识检索
    type: knowledge-retrieval
  height: 90
  id: '1723619551969'
  position: { x: 400, y: 200 }
  positionAbsolute: { x: 400, y: 200 }
  selected: false
  sourcePosition: right
  targetPosition: left
  type: custom
  width: 244
```

内置输出：`result`（数组）、`context`（拼接文本）。

---

## 10. http-request（HTTP 请求）

> 外部 HTTP 必须采用「原生请求 → 响应校验 → 后续动作」三段式：本节点只负责第 ① 段，下游必须接 `code` 响应校验 + `if-else` 路由，失败分支不得悬空（见 [../dify-dsl-compatibility.md §7](../dify-dsl-compatibility.md)）。

```yaml
- data:
    authorization:
      config: null
      type: no-auth                    # no-auth / bearer / api-key；密钥在 Dify 控制台配置
    body:
      data: []                         # type 为 none 时 data 必须为 []
      type: none                       # none / json / form-data / x-www-form-urlencoded / raw
    desc: ''
    headers: ''
    method: get                        # get / post / put / delete / patch
    params: ''
    retry_config:
      max_retries: 3
      retry_enabled: true
      retry_interval: 100              # ms
    selected: false
    ssl_verify: true
    timeout:
      max_connect_timeout: 10
      max_read_timeout: 30
      max_write_timeout: 10
    title: HTTP 请求
    type: http-request
    url: https://api.example.com
    variables: []
  height: 90
  id: '1723619551968'
  position: { x: 400, y: 200 }
  positionAbsolute: { x: 400, y: 200 }
  selected: false
  sourcePosition: right
  targetPosition: left
  type: custom
  width: 244
```

> 输出 `body` / `status_code` / `headers` 由运行时注入，下游 code 校验节点可直接 `value_selector: ['1723619551968', 'body']` 引用。

---

## 11. parameter-extractor（参数提取）

```yaml
- data:
    desc: ''
    instruction: |
      从用户输入中提取姓名、年龄、城市，输出 JSON。
    model:
      completion_params:
        temperature: 0
      mode: chat
      name: gpt-4
      provider: openai
    parameters:
    - description: 姓名
      name: name
      required: true
      type: string
    - description: 年龄
      name: age
      required: false
      type: number
    query:
    - sys
    - query
    selected: false
    title: 参数提取
    type: parameter-extractor
  height: 90
  id: '1723619551968'
  position: { x: 400, y: 200 }
  positionAbsolute: { x: 400, y: 200 }
  selected: false
  sourcePosition: right
  targetPosition: left
  type: custom
  width: 244
```

内置输出：每个 `parameter.name` 都成为输出字段。

---

## 12. question-classifier（问题分类）

```yaml
- data:
    categories:
    - description: 闲聊、问候
      name: chitchat
    - description: 业务相关
      name: query
    desc: ''
    instruction: |
      根据用户输入判断属于「业务问题」还是「闲聊」。
    model:
      completion_params:
        temperature: 0
      mode: chat
      name: gpt-4
      provider: openai
    query_variable_selector:
    - sys
    - query
    selected: false
    title: 问题分类
    type: question-classifier
  height: 90
  id: '1723619551968'
  position: { x: 400, y: 200 }
  positionAbsolute: { x: 400, y: 200 }
  selected: false
  sourcePosition: right
  targetPosition: left
  type: custom
  width: 244
```

内置输出：`class_name`、`class_id`；分支边 `sourceHandle` 等于对应 `categories[].name`。

---

## 13. assigner（变量赋值）

```yaml
- data:
    desc: ''
    items:
    - input_type: variable
      operation: over-write
      value:
      - sys
      - query
      variable_selector:
      - conversation
      - Language
      write_mode: over-write
    selected: false
    title: 变量赋值
    type: assigner
    version: '2'
  height: 88
  id: '1723619551968'
  position: { x: 400, y: 200 }
  positionAbsolute: { x: 400, y: 200 }
  selected: false
  sourcePosition: right
  targetPosition: left
  type: custom
  width: 244
```

---

## 14. iteration（迭代，Dify 1.x 现代结构）

> 禁止 0.x 旧版结构（`startNodeType` + 首个真实节点 `isIterationStart` + 容器→子节点边）；禁止 iteration / loop 嵌套（需嵌套时先展平）。完整规则见 [../dify-dsl-compatibility.md §9](../dify-dsl-compatibility.md) 与 [../loop-iteration/SKILL.md](../loop-iteration/SKILL.md)。

```yaml
# ① 迭代容器节点
- data:
    desc: ''
    error_handle_mode: remove-abnormal-output   # terminated / continue-on-error / remove-abnormal-output
    height: 300
    is_parallel: false
    iterator_input_type: array[object]           # 可选：array[object] / array[string] / array[number] / array[file]
    iterator_selector:
    - '1723619551967'                            # 上游 code 节点 ID
    - flat_records                               # 待迭代的一维数组
    output_selector:
    - '1723619551969'                            # 子图末节点 ID
    - result                                     # 子图末节点输出字段
    output_type: array[object]
    parallel_nums: 10
    selected: false
    start_node_id: 1723619551968start            # 指向专用 iteration-start 伪节点
    title: 批量处理
    type: iteration
    width: 900
  height: 300
  id: '1723619551968'
  position: { x: 400, y: 200 }
  positionAbsolute: { x: 400, y: 200 }
  selected: false
  sourcePosition: right
  targetPosition: left
  type: custom
  width: 900
  zIndex: 1

# ② 专用 iteration-start 伪节点（每个迭代必须且只能 1 个）
- data:
    desc: ''
    isInIteration: true
    selected: false
    title: ''                                    # 空字符串
    type: iteration-start
  draggable: false
  height: 48
  id: 1723619551968start                         # 容器 ID + "start"
  parentId: '1723619551968'
  position: { x: 24, y: 68 }                     # 相对容器坐标
  positionAbsolute: { x: 424, y: 268 }           # = 容器 position + 相对 position
  selectable: false
  sourcePosition: right
  targetPosition: left
  type: custom-iteration-start                   # 顶层 type，不是 custom
  width: 44
  zIndex: 1002

# ③ 子图真实节点（迭代体内普通节点）
- data:
    code: |
      def main(item) -> dict:
          return {"result": item}
    code_language: python3
    desc: ''
    isInIteration: true                          # 必需
    iteration_id: '1723619551968'                # 必需
    outputs:
      result:
        children: null
        type: object
    selected: false
    title: 子图处理
    type: code
    variables:
    - value_selector:
      - '1723619551968'
      - item                                     # 引用当前迭代项
      variable: item
  extent: parent                                 # 必需
  height: 80
  id: '1723619551969'
  parentId: '1723619551968'                      # 必需
  position: { x: 124, y: 54 }                    # 相对容器坐标
  positionAbsolute: { x: 524, y: 254 }           # = 容器 position + 相对 position
  selected: false
  sourcePosition: right
  targetPosition: left
  type: custom
  width: 244
  zIndex: 1002                                   # 子图节点固定 1002
```

### Iteration 内置 outputs（仅此两个）

| 字段 | 含义 | 引用方式 |
| ---- | ---- | -------- |
| `output` | `output_selector` 捕获的聚合输出数组 | 迭代外部：`value_selector: ['1723619551968', 'output']` |
| `item` | 当前迭代项（仅子图内可见） | 子图内：`{{#1723619551968.item#}}` 或 `value_selector: ['1723619551968', 'item']` |

> 不存在 `result` / `results` 输出变量（旧文档误写），引用会抛 `VariableNotFoundError`。

### Iteration 边规则

```yaml
# 1. iteration-start 伪节点 → 子图第一个真实节点（入口边）
- data:
    isInIteration: true
    iteration_id: '1723619551968'
    sourceType: iteration-start
    targetType: code
  id: '1723619551968start-source-1723619551969-target'
  source: 1723619551968start
  sourceHandle: source
  target: '1723619551969'
  targetHandle: target
  type: custom
  zIndex: 1002

# 2. 子图内节点之间（zIndex: 1002，isInIteration: true）
# 3. iteration → 下一个外部节点：isInIteration: false、iteration_id: null、zIndex: 0
```

> 关键：子图入口边从 `iteration-start` 伪节点出发（不存在容器→子节点直连边）；子图节点不回边到 iteration；边 data 不写 `isInLoop` / `loop_id`。

---

## 15. answer（直接回复，Chatflow 专用）

```yaml
- data:
    answer: |
      {{#1723619551968.text#}}
    desc: ''
    selected: false
    title: 直接回复
    type: answer
    variables: []
  height: 135
  id: '1723619551980'               # 使用 13 位时间戳，不要写 'answer'
  position: { x: 1000, y: 200 }
  positionAbsolute: { x: 1000, y: 200 }
  selected: false
  sourcePosition: right
  targetPosition: left
  type: custom
  width: 244
```

---

## 16. trigger-schedule（定时触发，Workflow 模式）

入口触发节点：无入边、有出边、与 `start` 互斥、最多 1 个、字段必须平铺在 `data` 上（禁止 `data.config` 嵌套）。无输出变量，触发时更新 `sys.timestamp`。

```yaml
# cron 模式（推荐）：必须显式声明 frequency 与 visual_config，缺字段会导致画布 React useMemo 崩溃
- data:
    cron_expression: '0 8 * * *'     # 平铺；标准 5 段 cron（分 时 日 月 周）
    desc: 每天 08:00（北京时间）触发
    frequency: null                  # 必须显式写
    mode: cron                       # cron / visual
    selected: false
    timezone: Asia/Shanghai          # 平铺；IANA 时区名
    title: 定时触发
    type: trigger-schedule
    visual_config: {}                # 必须显式写
  height: 92
  id: '1723619551968'
  position: { x: 80, y: 320 }
  positionAbsolute: { x: 80, y: 320 }
  selected: false
  sourcePosition: right
  targetPosition: left
  type: custom
  width: 244
```

```yaml
# visual 模式
- data:
    desc: 每天中午触发
    frequency: daily                 # hourly / daily / weekly / monthly
    mode: visual
    selected: false
    timezone: Asia/Shanghai
    title: 定时触发
    type: trigger-schedule
    visual_config:
      on_minute: 0                   # hourly 必填（0-59）
      time: '12:00 PM'               # daily / weekly / monthly 必填
      weekdays: [sun]                # weekly 必填：sun/mon/tue/wed/thu/fri/sat
      monthly_days: [1]              # monthly 必填：1-31 或 'last'
  height: 92
  id: '1723619551969'
  position: { x: 80, y: 320 }
  positionAbsolute: { x: 80, y: 320 }
  selected: false
  sourcePosition: right
  targetPosition: left
  type: custom
  width: 244
```

---

## 17. trigger-webhook（Webhook 触发，Workflow 模式）

字段同样平铺在 `data` 上；内置输出为 `variables` 中声明的每个变量；`webhook_url` 由运行时生成，无需填写。

```yaml
- data:
    async_mode: false
    body: []                         # [{name, type, required}]
    content_type: application/json
    desc: HTTP POST 触发
    headers: []                      # [{name, required}]
    method: post                     # GET/POST/PUT/DELETE/PATCH/HEAD
    params: []                       # [{name, type, required}]
    response_body: ''
    selected: false
    status_code: 200
    title: Webhook 触发
    type: trigger-webhook
    variables: []                    # 输出变量声明
  height: 92
  id: '1723619551968'
  position: { x: 80, y: 320 }
  positionAbsolute: { x: 80, y: 320 }
  selected: false
  sourcePosition: right
  targetPosition: left
  type: custom
  width: 244
```

---

## 18. custom-note（注释节点，画布说明卡片）

把长篇功能说明 / 字段口径 / 变更历史放在这里（`app.description` 只写一句话摘要，否则会导致 Dify 应用页面无法保存）。注释节点不参与运行、不需要任何连接边，`data.type` 为空字符串，节点类型在顶层 `type: custom-note`。

```yaml
- data:
    author: admin
    desc: ''
    height: 624
    selected: false
    showAuthor: false
    text: '{"root":{"children":[{"children":[{"detail":0,"format":0,"mode":"normal","style":"","text":"第一段文字","type":"text","version":1}],"direction":"ltr","format":"","indent":0,"type":"paragraph","version":1,"textFormat":0}],"direction":"ltr","format":"","indent":0,"type":"root","version":1}}'
    theme: blue                      # blue / yellow / green / pink / purple
    title: ''
    type: ''
    width: 560
  height: 624
  id: '1792027691487'
  position: { x: 0, y: 620 }         # 建议放在所有节点下方
  positionAbsolute: { x: 0, y: 620 }
  selected: false
  sourcePosition: right
  targetPosition: left
  type: custom-note                  # 顶层类型
  width: 560
  zIndex: 0
```

`data.text` 是 Lexical 富文本 JSON（`root.children[]` 为段落数组），**不要手写**，使用脚本生成（自动按标点折行、计算高度、追加到 nodes 末尾并同步 `app.description`）：

```bash
# 在技能目录的 templates/ 下执行（<skill_dir> 指 generate_dsl 技能目录）
cd <skill_dir>/templates

# ① 生成片段
node make_note_node.js --text-file note.txt --theme blue

# ② 直接写入 DSL，并同步改写 app.description（推荐）
node make_note_node.js --text-file note.txt --append-to ../../../dsl_output/<项目>/<workflow>.yml \
     --description "一句话摘要"
```

常用参数：`--theme`（主题色）、`--x/--y`（默认自动放在最下方节点下 200px）、`--width/--height`、`--max-line`（默认 120，0=不折行）、`--dry-run`（只打印不写入）。

---

## 通用字段说明

| 字段 | 含义 |
| ---- | ---- |
| `id` | 节点唯一 ID（13 位时间戳字符串；iteration-start 为 `<id>start`） |
| `type` | 顶层一般为 `custom`；专用伪节点例外（`custom-iteration-start` / `custom-note`）；具体类型在 `data.type` |
| `position.x/y` | 顶层节点为画布坐标；迭代子节点为相对父容器坐标 |
| `positionAbsolute` | 顶层节点与 position 一致；子节点 = 父容器 position + 相对 position |
| `data.title` | 用户可见名（中文友好） |
| `data.desc` | 节点功能描述 |
| `value_selector` | 变量引用：`[<node_id>, <var_name>]` |
| `{{#node_id.var#}}` | Prompt / 模板中的变量引用（template-transform 用 `{{ var }}` 不加 `#`） |

## 常见错误

| 错误 | 后果 | 修复 |
| ---- | ---- | ---- |
| 节点 ID 重复 / 使用 snake_case | 导入失败 | 全工作流唯一 13 位时间戳字符串 |
| ID 与保留字冲突 | 解析失败 | 避免 `if` / `for` / `while` 等 |
| 缺节点信封字段 | v0.7.0+ 导入失败 | 补齐 `height` / `width` / `positionAbsolute` / `sourcePosition` / `targetPosition` / `type: custom` |
| LLM 节点 prompt_template 缺 `id` | 导入或运行失败 | 每条消息加唯一 UUID |
| code.outputs 用数组 | 节点配置错误 | 用字典 `{var: {children: null, type}}` |
| `code` 中 `children: {}` | 运行时报 `Not all output parameters are validated` | 改为 `children: null` |
| end.outputs 用字典 | 节点配置错误 | end 节点 outputs 必须是数组 |
| if-else 缺 cases 外 conditions | 部分版本解析失败 | 复制一份 conditions 到 cases 外 |
| code 变量名与 `main()` 形参不一致 | 运行时 TypeError | 逐字对齐（注入名可与源输出名不同） |
| template-transform 变量缺 `value_selector` | 模板渲染失败 | 补齐 `variables` 字段 |
| trigger-schedule / trigger-webhook 字段嵌套在 `data.config` | 画布渲染崩溃 | 字段全部平铺在 `data` 上 |
| trigger-schedule cron 模式缺 `frequency` / `visual_config` | 画布渲染崩溃 | cron 模式写 `frequency: null` + `visual_config: {}` |
| 迭代缺 `custom-iteration-start` 或 `start_node_id` 未指向它 | 1.x 画布渲染异常 | 添加伪节点并指向 `<迭代ID>start` |
| 迭代子图节点缺 `extent: parent` / `parentId` / `zIndex: 1002` 或 `data.isInIteration` / `data.iteration_id` | UI 渲染失败 / 错位 | 逐项补齐 |
| 迭代子图节点用画布绝对坐标当 `position` | 子图节点漂移到容器外 | 用相对容器坐标 + 正确 `positionAbsolute` |
| 迭代容器→子节点直连边 / 子节点→iteration 回边 | 与现代结构冲突 / 渲染失败 | 入口边从伪节点出发；回边删除 |
| 引用 `<迭代ID>.results` / `.result` | 运行时 VariableNotFoundError | 外部用 `.output`，子图内用 `.item` |
| 边 data 保留 `isInLoop` / `loop_id` | Dify 1.16.1 画布 useMemo 崩溃 | 整字段删除 |
| 触发器写 `trigger_time` 等输出变量 | 运行时变量未定义 | 定时触发器无输出，用 `{{#sys.timestamp#}}` |
| LLM 节点 `model.provider` 未配置 | 运行失败 | 在 Dify 控制台配置模型供应商 |
