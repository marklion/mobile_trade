<template>
  <el-container class="trade-page">
    <el-main class="trade-main">
      <section class="trade-section">
        <div class="section-header">
          <h3>采销组合列表</h3>
          <el-button type="primary" icon="el-icon-plus" @click="open_create_group">新增采销组合</el-button>
        </div>
        <page-content ref="group_list" body_key="groups" req_url="/trade/trade_order_group_search" :enable="true">
          <template #default="slotProps">
            <el-table :data="slotProps.content" stripe style="width: 100%;">
              <el-table-column prop="id" label="组合ID" width="90" align="center" />
              <el-table-column prop="name" label="组合名称" min-width="180" show-overflow-tooltip />
              <el-table-column prop="order_count" label="订单数" width="90" align="center" />
              <el-table-column prop="running_order_count" label="进行中" width="90" align="center" />
              <el-table-column prop="unsettled_order_count" label="待结算" width="90" align="center" />
              <el-table-column label="状态" width="110" align="center">
                <template #default="scope">
                  <el-tag :type="group_status_type(scope.row)">{{ group_status_text(scope.row) }}</el-tag>
                </template>
              </el-table-column>
              <el-table-column label="利润" width="150" align="right">
                <template #default="scope">
                  <span v-if="scope.row.all_settled" :class="scope.row.profit >= 0 ? 'profit-positive' : 'profit-negative'">￥{{ format_number(scope.row.profit) }}</span>
                  <span v-else>-</span>
                </template>
              </el-table-column>
              <el-table-column prop="createdAt" label="创建时间" width="165" align="center" />
              <el-table-column label="操作" width="90" fixed="right" align="center">
                <template #default="scope">
                  <el-button type="danger" size="mini" :loading="deleting_group_id === scope.row.id" @click="delete_group(scope.row)">删除</el-button>
                </template>
              </el-table-column>
            </el-table>
          </template>
        </page-content>
      </section>

      <section class="trade-section">
        <div class="section-header">
          <h3>贸易订单列表</h3>
          <div>
            <el-button icon="el-icon-upload2" @click="open_import">Excel 批量导入</el-button>
            <el-button type="success" icon="el-icon-plus" @click="open_create">创建订单</el-button>
          </div>
        </div>
        <div class="trade-toolbar">
          <trade-order-group-select v-model="filters.group_id" placeholder="全部采销组合" style="width: 220px;" />
          <el-input v-model.trim="filters.plate" placeholder="主车或挂车车牌" clearable style="width: 190px;" @keyup.enter.native="search_orders" />
          <trade-contract-select v-model="filters.contract_id" placeholder="全部合同" style="width: 300px;" />
          <el-select v-model="filters.running" placeholder="全部状态" clearable style="width: 130px;">
            <el-option label="进行中" value="true" />
            <el-option label="已结束" value="false" />
          </el-select>
          <el-button type="primary" icon="el-icon-search" @click="search_orders">查询</el-button>
          <el-button @click="reset_filters">重置</el-button>
        </div>
        <page-content ref="order_list" body_key="orders" req_url="/trade/trade_order_search" :req_body="query_body" :enable="true">
          <template #default="slotProps">
            <el-table :data="slotProps.content" stripe style="width: 100%;">
              <el-table-column type="expand">
                <template #default="scope">
                  <el-descriptions :column="3" border size="small" class="order-detail">
                    <el-descriptions-item label="合同ID">{{ scope.row.contract.id }}</el-descriptions-item>
                    <el-descriptions-item label="合同开始日期">{{ scope.row.contract.begin_date }}</el-descriptions-item>
                    <el-descriptions-item label="合同结束日期">{{ scope.row.contract.end_date }}</el-descriptions-item>
                    <el-descriptions-item label="主车">{{ scope.row.main_vehicle.plate }}</el-descriptions-item>
                    <el-descriptions-item label="挂车">{{ scope.row.behind_vehicle.plate }}</el-descriptions-item>
                    <el-descriptions-item label="司机电话">{{ scope.row.driver.phone }}</el-descriptions-item>
                  </el-descriptions>
                </template>
              </el-table-column>
              <el-table-column prop="id" label="订单ID" width="90" align="center" />
              <el-table-column label="采销组合" min-width="150" show-overflow-tooltip>
                <template #default="scope">{{ scope.row.group ? `#${scope.row.group.id} ${scope.row.group.name}` : '-' }}</template>
              </el-table-column>
              <el-table-column prop="contract.stuff.name" label="物料" min-width="120" show-overflow-tooltip />
              <el-table-column label="交易公司" min-width="220" show-overflow-tooltip>
                <template #default="scope">
                  <div class="company-cell">
                    <span class="company-name">{{ scope.row.contract.company.name }}</span>
                    <el-button v-if="scope.row.plan_id" type="primary" plain size="mini" @click="open_linked_plan(scope.row)">查看</el-button>
                    <el-button v-else-if="scope.row.can_link" type="primary" plain size="mini" @click="open_link(scope.row)">关联</el-button>
                  </div>
                </template>
              </el-table-column>
              <el-table-column label="类型" width="80" align="center">
                <template #default="scope">
                  <el-tag :type="scope.row.contract.is_buy ? 'warning' : 'success'">
                    {{ scope.row.contract.is_buy ? '采购' : '销售' }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column label="主车 / 挂车" min-width="190">
                <template #default="scope">
                  <div>{{ scope.row.main_vehicle.plate }}</div>
                  <div class="secondary-text">{{ scope.row.behind_vehicle.plate }}</div>
                </template>
              </el-table-column>
              <el-table-column prop="driver.name" label="司机" width="110" show-overflow-tooltip />
              <el-table-column label="单价" width="110" align="right">
                <template #default="scope">￥{{ format_number(scope.row.unit_price) }}</template>
              </el-table-column>
              <el-table-column label="装载量" width="110" align="right">
                <template #default="scope">{{ format_number(scope.row.count) }}</template>
              </el-table-column>
              <el-table-column label="金额" width="120" align="right">
                <template #default="scope">￥{{ order_amount(scope.row) }}</template>
              </el-table-column>
              <el-table-column label="状态" width="100" align="center">
                <template #default="scope">
                  <el-tag :type="status_type(scope.row)">{{ status_text(scope.row) }}</el-tag>
                </template>
              </el-table-column>
              <el-table-column label="结算状态" width="100" align="center">
                <template #default="scope">
                  <el-tag :type="scope.row.is_settled ? 'success' : 'info'">{{ scope.row.is_settled ? '已结算' : '未结算' }}</el-tag>
                </template>
              </el-table-column>
              <el-table-column label="完成时间" width="165" align="center">
                <template #default="scope">{{ scope.row.load_date || '-' }}</template>
              </el-table-column>
              <el-table-column label="操作" width="310" fixed="right" align="center">
                <template #default="scope">
                  <el-button v-if="scope.row.running && !scope.row.plan_id" type="success" size="mini" @click="open_finish(scope.row)">完成</el-button>
                  <el-button v-if="scope.row.running" type="danger" size="mini" @click="cancel_order(scope.row)">取消</el-button>
                  <el-button v-if="!scope.row.is_settled && !scope.row.plan_id" type="text" size="mini" @click="open_change_price(scope.row)">调价</el-button>
                  <el-button type="text" size="mini" @click="open_history(scope.row)">历史</el-button>
                </template>
              </el-table-column>
            </el-table>
          </template>
        </page-content>
      </section>
    </el-main>
    <el-dialog title="新增采销组合" :visible.sync="show_create_group_dialog" width="480px" :close-on-click-modal="false">
      <el-form ref="group_form" :model="group_form" :rules="group_rules" label-width="100px">
        <el-form-item label="组合名称" prop="name">
          <el-input v-model.trim="group_form.name" maxlength="100" show-word-limit placeholder="请输入采销组合名称" @keyup.enter.native="create_group" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="show_create_group_dialog = false">取消</el-button>
        <el-button type="primary" :loading="creating_group" @click="create_group">确定</el-button>
      </template>
    </el-dialog>
    <el-dialog title="创建贸易订单" :visible.sync="show_create_dialog" width="560px" :close-on-click-modal="false">
      <el-form :key="create_form_version" ref="create_form" :model="create_form" :rules="create_rules" label-width="100px">
        <el-form-item label="采销组合" prop="group_id">
          <trade-order-group-select v-model="create_form.group_id" />
        </el-form-item>
        <el-form-item label="贸易合同" prop="contract_id">
          <trade-contract-select v-model="create_form.contract_id" only-enabled placeholder="请选择已启用合同" @select="contract_selected" />
        </el-form-item>
        <el-form-item label="选择车辆">
          <el-select v-model="selected_vehicle" filterable placeholder="选择历史记录或车队车辆，也可手动输入" style="width: 100%;" @change="vehicle_selected">
            <page-content v-if="create_form.contract_id" :key="vehicle_pair_url" ref="vehicle_history" body_key="pairs" :req_url="vehicle_pair_url" :enable="true">
              <template #default="slotProps">
                <el-option v-for="(item, index) in slotProps.content" :key="`history-${index}-${item.search_cond}`" :label="history_label(item)" :value="item" />
              </template>
            </page-content>
            <page-content ref="vehicle_options" body_key="vehicle_teams" req_url="/global/get_vehicle_team" :enable="true">
              <template #default="slotProps">
                <el-option-group v-for="team in slotProps.content" :key="team.id" :label="team.name">
                  <el-option v-for="set in team.vehicle_sets" :key="set.id" :label="vehicle_label(set)" :value="set" />
                </el-option-group>
              </template>
            </page-content>
          </el-select>
        </el-form-item>
        <el-form-item label="主车牌" prop="main_vehicle_plate">
          <el-input v-model.trim="create_form.main_vehicle_plate" placeholder="请输入主车牌" />
        </el-form-item>
        <el-form-item label="挂车牌" prop="behind_vehicle_plate">
          <el-input v-model.trim="create_form.behind_vehicle_plate" placeholder="请输入挂车牌" />
        </el-form-item>
        <el-form-item label="司机姓名" prop="driver_name">
          <el-input v-model.trim="create_form.driver_name" placeholder="请输入司机姓名" />
        </el-form-item>
        <el-form-item label="司机电话" prop="driver_phone">
          <el-input v-model.trim="create_form.driver_phone" placeholder="请输入司机电话" />
        </el-form-item>
        <el-form-item label="单价" prop="unit_price">
          <el-input-number v-model="create_form.unit_price" :min="0" :precision="2" :step="1" controls-position="right" style="width: 100%;" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="show_create_dialog = false">取消</el-button>
        <el-button type="primary" :loading="creating" @click="create_order">确定</el-button>
      </template>
    </el-dialog>
    <el-dialog title="Excel 批量创建贸易订单" :visible.sync="show_import_dialog" width="1080px" :close-on-click-modal="false" :close-on-press-escape="!import_busy" :show-close="!import_busy">
      <el-form ref="import_form" :model="import_form" :rules="create_rules" label-width="100px" inline>
        <el-form-item label="采销组合" prop="group_id">
          <trade-order-group-select v-model="import_form.group_id" :disabled="importing" style="width: 280px;" />
        </el-form-item>
        <el-form-item label="贸易合同" prop="contract_id">
          <trade-contract-select v-model="import_form.contract_id" only-enabled placeholder="请选择已启用合同" :disabled="importing" style="width: 360px;" @select="import_contract_selected" />
        </el-form-item>
      </el-form>
      <div class="import-actions">
        <el-upload ref="import_upload" action="#" accept=".xlsx" :auto-upload="false" :show-file-list="false" :disabled="import_busy" :on-change="import_file_changed">
          <el-button type="primary" icon="el-icon-upload2" :loading="import_parsing" :disabled="importing">选择 XLSX 文件</el-button>
        </el-upload>
        <el-button icon="el-icon-download" :disabled="importing" @click="download_import_template">下载模板</el-button>
        <span v-if="import_file_name" class="secondary-text">{{ import_file_name }}</span>
      </div>
      <el-alert title="组合和合同在上方统一选择；表格从第二行开始填写主车牌、挂车牌、司机姓名、司机电话和单价。创建失败的行可修正文件后重新导入。" type="info" :closable="false" show-icon />
      <div v-if="import_rows.length > 0" class="import-summary">
        共 {{ import_rows.length }} 行，待创建或重试 {{ import_pending_rows.length }} 行，创建成功 {{ import_success_count }} 行，失败 {{ import_failed_count }} 行
      </div>
      <el-table v-if="import_rows.length > 0" :data="import_rows" border stripe max-height="360" class="import-table">
        <el-table-column prop="row_number" label="Excel 行号" width="90" align="center" />
        <el-table-column prop="main_vehicle_plate" label="主车牌" min-width="110" />
        <el-table-column prop="behind_vehicle_plate" label="挂车牌" min-width="110" />
        <el-table-column prop="driver_name" label="司机姓名" min-width="100" />
        <el-table-column prop="driver_phone" label="司机电话" min-width="120" />
        <el-table-column label="单价" width="100" align="right">
          <template #default="scope">{{ scope.row.unit_price === null ? '-' : format_number(scope.row.unit_price) }}</template>
        </el-table-column>
        <el-table-column label="结果" min-width="230">
          <template #default="scope">
            <el-tag v-if="scope.row.status === 'success'" type="success">创建成功 #{{ scope.row.order_id }}</el-tag>
            <span v-else-if="scope.row.status === 'creating'"><i class="el-icon-loading" /> 正在创建</span>
            <span v-else-if="scope.row.error" class="import-error">{{ scope.row.error }}</span>
            <span v-else>待创建</span>
          </template>
        </el-table-column>
      </el-table>
      <template #footer>
        <el-button :disabled="import_busy" @click="show_import_dialog = false">关闭</el-button>
        <el-button type="primary" :loading="importing" :disabled="import_busy || import_pending_rows.length === 0" @click="create_imported_orders">批量创建</el-button>
      </template>
    </el-dialog>
    <el-dialog :title="`关联贸易订单 #${link_order ? link_order.id : ''} 的采购计划`" :visible.sync="show_link_dialog" width="520px" append-to-body :close-on-click-modal="false">
      <div v-loading="link_loading">
        <el-alert title="提交后将基于当前贸易订单创建工厂采购计划" type="info" :closable="false" show-icon />
        <el-form ref="link_form" :model="link_form" :rules="link_rules" label-width="100px" class="link-form">
          <el-form-item label="采购合同" prop="contract_id">
            <el-select v-model="link_form.contract_id" placeholder="请选择采购合同" style="width: 100%;" @change="link_contract_changed">
              <el-option v-for="contract in link_contracts" :key="contract.id" :label="link_contract_label(contract)" :value="contract.id" />
            </el-select>
          </el-form-item>
          <el-form-item label="合同物料" prop="stuff_id">
            <el-select v-model="link_form.stuff_id" placeholder="请选择合同中的物料" style="width: 100%;">
              <el-option v-for="stuff in available_link_stuff" :key="stuff.id" :label="stuff.name" :value="stuff.id" />
            </el-select>
          </el-form-item>
          <el-form-item label="计划日期" prop="plan_time">
            <el-date-picker v-model="link_form.plan_time" type="date" value-format="yyyy-MM-dd" placeholder="请选择计划日期" style="width: 100%;" />
          </el-form-item>
          <el-form-item label="用途" prop="use_for">
            <el-select v-model="link_form.use_for" placeholder="请选择用途" style="width: 100%;">
              <el-option v-for="item in use_for_array" :key="item" :label="item" :value="item" />
            </el-select>
          </el-form-item>
          <el-form-item label="卸货地点" prop="drop_address">
            <el-cascader v-model="link_form.drop_address" placeholder="请选择，可搜索" :options="getRegion()" filterable style="width: 100%;" />
          </el-form-item>
          <el-form-item v-if="support_location_detail" label="详细地址" prop="location_detail">
            <el-input v-model="link_form.location_detail" placeholder="请输入详细地址：门牌号" />
          </el-form-item>
          <el-form-item label="备注" prop="comment">
            <el-input v-model="link_form.comment" type="textarea" :rows="2" placeholder="请输入备注" />
          </el-form-item>
        </el-form>
      </div>
      <template #footer>
        <el-button @click="show_link_dialog = false">取消</el-button>
        <el-button type="primary" :loading="creating_link" @click="submit_link">提交</el-button>
      </template>
    </el-dialog>
    <el-drawer destroy-on-close title="计划详情" :visible.sync="show_plan_detail" direction="rtl" size="70%" append-to-body>
      <order-detail v-if="focus_plan" :motived="false" :plan="focus_plan" @refresh="linked_plan_changed" />
    </el-drawer>
    <el-dialog title="完成贸易订单" :visible.sync="show_finish_dialog" width="560px" :close-on-click-modal="false">
      <el-form ref="finish_form" :model="finish_form" :rules="finish_rules" label-width="100px">
        <el-form-item label="订单ID">
          <span>#{{ finish_form.id }}</span>
        </el-form-item>
        <el-form-item label="实际装载量" prop="count">
          <el-input-number v-model="finish_form.count" :min="0" :precision="3" :step="1" controls-position="right" style="width: 100%;" />
        </el-form-item>
        <el-form-item label="图片附件" prop="attachment">
          <el-upload ref="finish_upload" :action="$make_file_url()" accept="image/*" list-type="picture-card" :limit="1" :on-success="finish_attachment_uploaded" :on-remove="finish_attachment_removed" :on-exceed="finish_attachment_exceed">
            <i class="el-icon-plus" />
          </el-upload>
        </el-form-item>
        <el-form-item label="纬度" prop="lat">
          <el-input-number v-model="finish_form.lat" :min="-90" :max="90" :precision="6" :step="0.000001" controls-position="right" placeholder="请输入纬度" style="width: 100%;" />
        </el-form-item>
        <el-form-item label="经度" prop="lon">
          <el-input-number v-model="finish_form.lon" :min="-180" :max="180" :precision="6" :step="0.000001" controls-position="right" placeholder="请输入经度" style="width: 100%;" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="show_finish_dialog = false">取消</el-button>
        <el-button type="primary" :loading="finishing" @click="finish_order">确定</el-button>
      </template>
    </el-dialog>
    <el-dialog :title="`贸易订单 #${history_order_id} 历史节点`" :visible.sync="show_history_dialog" width="600px">
      <div v-loading="history_loading" class="history-content">
        <el-timeline v-if="history_nodes.length > 0">
          <el-timeline-item v-for="node in history_nodes" :key="node.id" :timestamp="node.timestamp" placement="top">
            <div class="history-title">
              <span>{{ node.action }}</span>
              <span class="secondary-text">操作人：{{ node.operator || '-' }}</span>
            </div>
            <div v-if="node.lat !== null && node.lat !== undefined" class="history-location">定位：{{ node.lat }}, {{ node.lon }}</div>
            <el-image v-if="node.attachment" class="history-attachment" :src="node.attachment" :preview-src-list="[node.attachment]" fit="cover" />
          </el-timeline-item>
        </el-timeline>
        <div v-else-if="!history_loading" class="secondary-text history-empty">暂无历史节点</div>
      </div>
    </el-dialog>
    <trade-order-price-dialog ref="price_dialog" @changed="price_changed" />
  </el-container>
</template>

<script>
import PageContent from '@/components/PageContent.vue'
import TradeContractSelect from '@/components/TradeContractSelect.vue'
import TradeOrderGroupSelect from '@/components/TradeOrderGroupSelect.vue'
import TradeOrderPriceDialog from '@/components/TradeOrderPriceDialog.vue'
import OrderDetail from '@/components/OrderDetail.vue'
import moment from 'moment'
import { pcTextArr } from 'element-china-area-data'

const empty_create_form = () => ({
    group_id: '',
    contract_id: '',
    contract_is_buy: null,
    main_vehicle_plate: '',
    behind_vehicle_plate: '',
    driver_name: '',
    driver_phone: '',
    unit_price: 0
})

const empty_import_form = () => ({
    group_id: '',
    contract_id: '',
    contract_is_buy: null
})

const import_headers = ['主车牌', '挂车牌', '司机姓名', '司机电话', '单价']

export default {
    name: 'TradeOrder',
    components: {
        'page-content': PageContent,
        'trade-contract-select': TradeContractSelect,
        'trade-order-group-select': TradeOrderGroupSelect,
        'trade-order-price-dialog': TradeOrderPriceDialog,
        'order-detail': OrderDetail
    },
    data: function() {
        const validate_count = (rule, value, callback) => {
            if (value > 0) {
                callback()
            } else {
                callback(new Error('实际装载量必须大于0'))
            }
        }
        return {
            filters: {
                group_id: '',
                plate: '',
                contract_id: '',
                running: ''
            },
            show_create_group_dialog: false,
            creating_group: false,
            deleting_group_id: null,
            group_form: {
                name: ''
            },
            group_rules: {
                name: [{ required: true, message: '请输入采销组合名称', trigger: 'blur' }]
            },
            show_create_dialog: false,
            show_finish_dialog: false,
            show_history_dialog: false,
            history_order_id: null,
            history_nodes: [],
            history_loading: false,
            creating: false,
            creating_link: false,
            finishing: false,
            create_form_version: 0,
            create_form: empty_create_form(),
            selected_vehicle: null,
            show_import_dialog: false,
            import_form: empty_import_form(),
            import_rows: [],
            import_file_name: '',
            import_parsing: false,
            importing: false,
            link_order: null,
            link_contracts: [],
            link_loading: false,
            show_link_dialog: false,
            support_location_detail: false,
            use_for_array: ['气化', '气站', '其他'],
            link_form: {
                contract_id: '',
                stuff_id: '',
                plan_time: '',
                use_for: '',
                drop_address: [],
                location_detail: '',
                comment: ''
            },
            link_rules: {
                contract_id: [{ required: true, type: 'number', message: '请选择采购合同', trigger: 'change' }],
                stuff_id: [{ required: true, type: 'number', message: '请选择合同物料', trigger: 'change' }],
                plan_time: [{ required: true, message: '请选择计划日期', trigger: 'change' }],
                use_for: [{ required: true, message: '请选择用途', trigger: 'change' }],
                drop_address: [{ required: true, type: 'array', message: '请选择卸货地点', trigger: 'change' }]
            },
            show_plan_detail: false,
            focus_plan: null,
            create_rules: {
                group_id: [{ required: true, type: 'number', min: 1, message: '请选择采销组合', trigger: 'change' }],
                contract_id: [{ required: true, type: 'number', min: 1, message: '请选择贸易合同', trigger: 'change' }],
                main_vehicle_plate: [
                    { required: true, message: '请输入主车牌', trigger: 'blur' },
                    { validator: this.carNoValidator, message: '请输入正确的车牌号码', trigger: 'blur' }
                ],
                behind_vehicle_plate: [
                    { required: true, message: '请输入挂车牌', trigger: 'blur' },
                    { validator: this.carNoValidator, message: '请输入正确的车牌号码', trigger: 'blur' }
                ],
                driver_name: [
                    { required: true, message: '请输入司机姓名', trigger: 'blur' },
                    { pattern: /^[\u4e00-\u9fa5·]{2,10}$/, message: '请输入正确的司机姓名', trigger: 'blur' }
                ],
                driver_phone: [
                    { required: true, message: '请输入司机电话', trigger: 'blur' },
                    { pattern: /^1[3-9]\d{9}$/, message: '请输入正确的手机号码', trigger: 'blur' }
                ],
                unit_price: [{ required: true, type: 'number', min: 0, message: '单价不能小于0', trigger: 'change' }]
            },
            finish_form: {
                id: null,
                count: 0,
                attachment: '',
                lat: null,
                lon: null
            },
            finish_rules: {
                count: [
                    { required: true, type: 'number', message: '请输入实际装载量', trigger: 'change' },
                    { validator: validate_count, trigger: 'change' }
                ],
                attachment: [{ required: true, message: '请上传图片附件', trigger: 'change' }],
                lat: [{ required: true, type: 'number', min: -90, max: 90, message: '请输入-90到90之间的纬度', trigger: 'change' }],
                lon: [{ required: true, type: 'number', min: -180, max: 180, message: '请输入-180到180之间的经度', trigger: 'change' }]
            }
        }
    },
    computed: {
        query_body: function() {
            const body = {}
            if (this.filters.group_id) {
                body.group_id = this.filters.group_id
            }
            if (this.filters.plate) {
                body.plate = this.filters.plate
            }
            if (this.filters.contract_id) {
                body.contract_id = this.filters.contract_id
            }
            if (this.filters.running !== '') {
                body.running = this.filters.running === 'true'
            }
            return body
        },
        vehicle_api_prefix: function() {
            return this.create_form.contract_is_buy === false ? 'supplier' : 'customer'
        },
        vehicle_pair_url: function() {
            return `/${this.vehicle_api_prefix}/get_vehicle_pair`
        },
        import_busy: function() {
            return this.import_parsing || this.importing
        },
        import_pending_rows: function() {
            return this.import_rows.filter(row => row.status === 'ready' || row.status === 'error')
        },
        import_success_count: function() {
            return this.import_rows.filter(row => row.status === 'success').length
        },
        import_failed_count: function() {
            return this.import_rows.filter(row => row.status === 'invalid' || row.status === 'error').length
        },
        available_link_stuff: function() {
            const contract = this.link_contracts.find(item => item.id === this.link_form.contract_id)
            return contract && contract.stuff ? contract.stuff : []
        }
    },
    methods: {
        format_number: function(value) {
            return Number(value || 0).toFixed(2)
        },
        order_amount: function(order) {
            return (Number(order.unit_price || 0) * Number(order.count || 0)).toFixed(2)
        },
        group_status_text: function(group) {
            if (group.order_count === 0) {
                return '暂无订单'
            }
            if (group.all_settled) {
                return '已全部结算'
            }
            return group.running_order_count > 0 ? '进行中' : '待结算'
        },
        group_status_type: function(group) {
            if (group.all_settled) {
                return 'success'
            }
            return group.order_count === 0 ? 'info' : 'warning'
        },
        status_text: function(order) {
            if (order.running) {
                return '进行中'
            }
            return order.load_date ? '已完成' : '已取消'
        },
        status_type: function(order) {
            if (order.running) {
                return 'warning'
            }
            return order.load_date ? 'success' : 'info'
        },
        vehicle_label: function(set) {
            const main_plate = set.main_vehicle ? set.main_vehicle.plate : '无主车'
            const behind_plate = set.behind_vehicle ? set.behind_vehicle.plate : '无挂车'
            const driver_name = set.driver ? set.driver.name : '无司机'
            const driver_phone = set.driver && set.driver.phone ? `（${set.driver.phone}）` : ''
            return `${main_plate} / ${behind_plate} / ${driver_name}${driver_phone}`
        },
        history_label: function(item) {
            return item.search_cond || `${item.main_vehicle_plate}-${item.behind_vehicle_plate}-${item.driver_name}-${item.driver_phone}`
        },
        vehicle_selected: function(vehicle) {
            if (vehicle.main_vehicle) {
                this.create_form.main_vehicle_plate = vehicle.main_vehicle.plate
                this.create_form.behind_vehicle_plate = vehicle.behind_vehicle.plate
                this.create_form.driver_name = vehicle.driver.name
                this.create_form.driver_phone = vehicle.driver.phone
            } else {
                this.create_form.main_vehicle_plate = vehicle.main_vehicle_plate
                this.create_form.behind_vehicle_plate = vehicle.behind_vehicle_plate
                this.create_form.driver_name = vehicle.driver_name
                this.create_form.driver_phone = vehicle.driver_phone
            }
            this.selected_vehicle = null
            this.$nextTick(() => {
                this.$refs.create_form.clearValidate(['main_vehicle_plate', 'behind_vehicle_plate', 'driver_name', 'driver_phone'])
            })
        },
        contract_selected: function(contract) {
            this.create_form.contract_is_buy = contract ? contract.is_buy : null
            this.selected_vehicle = null
        },
        getRegion: function() {
            return pcTextArr
        },
        link_contract_label: function(contract) {
            const number = contract.number ? ` ${contract.number}` : ''
            return `#${contract.id}${number}（${contract.begin_time || '-'} 至 ${contract.end_time || '-'}）`
        },
        link_contract_changed: function() {
            this.link_form.stuff_id = ''
            if (this.available_link_stuff.length === 1) {
                this.link_form.stuff_id = this.available_link_stuff[0].id
            }
        },
        open_link: async function(row) {
            this.link_order = row
            this.link_contracts = []
            this.link_form = {
                contract_id: '',
                stuff_id: '',
                plan_time: moment().format('YYYY-MM-DD'),
                use_for: '',
                drop_address: [],
                location_detail: '',
                comment: ''
            }
            this.show_link_dialog = true
            this.link_loading = true
            try {
                const [resp, locationResp] = await Promise.all([
                    this.$send_req('/trade/trade_order_link_contracts', {
                        trade_contract_id: row.contract.id
                    }),
                    this.$send_req('/global/get_support_location_detail', {})
                ])
                this.link_contracts = resp.contracts || []
                this.support_location_detail = locationResp.support_location_detail
                if (this.link_contracts.length === 1) {
                    this.link_form.contract_id = this.link_contracts[0].id
                    this.link_contract_changed()
                }
                this.$nextTick(() => {
                    if (this.$refs.link_form) {
                        this.$refs.link_form.clearValidate()
                    }
                })
            } catch (error) {
                this.show_link_dialog = false
                console.error(error)
            } finally {
                this.link_loading = false
            }
        },
        isCarNo: function(carNo) {
            const regularPlatePattern = /^[京津沪渝冀豫云辽黑湘皖鲁新苏浙赣鄂桂甘晋蒙陕吉闽贵粤青藏川宁琼][A-HJ-NP-Z][A-HJ-NP-Z0-9]{4}[A-HJ-NP-Z0-9挂学警港澳]$/
            const newEnergyPlatePattern = /^[京津沪渝冀豫云辽黑湘皖鲁新苏浙赣鄂桂甘晋蒙陕吉闽贵粤青藏川宁琼][A-HJ-NP-Z]((\d{5}[DF])|([DF][A-HJ-NP-Z0-9]\d{4}))$/
            return regularPlatePattern.test(carNo) || newEnergyPlatePattern.test(carNo)
        },
        carNoValidator: function(rule, carNo, callback) {
            if (this.isCarNo(carNo)) {
                callback()
            } else {
                callback(new Error(rule.message))
            }
        },
        refresh_groups: function(pageNo) {
            const list = this.$refs.group_list
            if (list) {
                list.refresh(pageNo || list.cur_page)
            }
        },
        refresh_current: function() {
            const list = this.$refs.order_list
            list.refresh(list.cur_page)
            this.refresh_groups()
        },
        search_orders: function() {
            this.$nextTick(() => {
                this.$refs.order_list.refresh(1)
            })
        },
        reset_filters: function() {
            this.filters = {
                group_id: '',
                plate: '',
                contract_id: '',
                running: ''
            }
            this.search_orders()
        },
        open_create_group: function() {
            this.group_form = { name: moment().format('YYYY-MM-DD') }
            this.show_create_group_dialog = true
            this.$nextTick(() => {
                if (this.$refs.group_form) {
                    this.$refs.group_form.clearValidate()
                }
            })
        },
        create_group: function() {
            this.$refs.group_form.validate(async valid => {
                if (!valid) {
                    return
                }
                this.creating_group = true
                try {
                    await this.$send_req('/trade/trade_order_group_create', {
                        name: this.group_form.name
                    })
                    this.$message.success('采销组合创建成功')
                    this.show_create_group_dialog = false
                    this.refresh_groups(1)
                } catch (error) {
                    console.error(error)
                } finally {
                    this.creating_group = false
                }
            })
        },
        delete_group: async function(row) {
            try {
                await this.$confirm(`确定删除采销组合 #${row.id} ${row.name} 吗？删除后不能再用于新订单，已有订单仍保留原组合信息。`, '删除确认', {
                    confirmButtonText: '确定删除',
                    cancelButtonText: '取消',
                    type: 'warning'
                })
                this.deleting_group_id = row.id
                await this.$send_req('/trade/trade_order_group_delete', { id: row.id })
                this.$message.success('采销组合已删除')
                if (this.filters.group_id === row.id) {
                    this.filters.group_id = ''
                    this.search_orders()
                }
                if (this.create_form.group_id === row.id) {
                    this.create_form.group_id = ''
                }
                this.refresh_groups()
            } catch (error) {
                console.log(error)
            } finally {
                this.deleting_group_id = null
            }
        },
        open_create: function() {
            this.create_form = empty_create_form()
            this.selected_vehicle = null
            this.create_form_version += 1
            this.show_create_dialog = true
        },
        open_import: function() {
            this.import_form = empty_import_form()
            this.import_rows = []
            this.import_file_name = ''
            this.show_import_dialog = true
            this.$nextTick(() => {
                if (this.$refs.import_form) {
                    this.$refs.import_form.clearValidate()
                }
                if (this.$refs.import_upload) {
                    this.$refs.import_upload.clearFiles()
                }
            })
        },
        import_contract_selected: function(contract) {
            this.import_form.contract_is_buy = contract ? contract.is_buy : null
        },
        download_import_template: async function() {
            try {
                const Excel = require('exceljs')
                const workbook = new Excel.Workbook()
                const worksheet = workbook.addWorksheet('贸易订单导入')
                worksheet.columns = [
                    { header: '主车牌', key: 'main_vehicle_plate', width: 18 },
                    { header: '挂车牌', key: 'behind_vehicle_plate', width: 18 },
                    { header: '司机姓名', key: 'driver_name', width: 16 },
                    { header: '司机电话', key: 'driver_phone', width: 20 },
                    { header: '单价', key: 'unit_price', width: 14 }
                ]
                worksheet.addRow({
                    main_vehicle_plate: '京A12345',
                    behind_vehicle_plate: '京A1234挂',
                    driver_name: '张三',
                    driver_phone: '13800138000',
                    unit_price: 100
                })
                worksheet.getRow(1).font = { bold: true }
                worksheet.getRow(1).alignment = { horizontal: 'center' }
                const buffer = await workbook.xlsx.writeBuffer()
                const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
                const url = URL.createObjectURL(blob)
                const link = document.createElement('a')
                link.href = url
                link.download = '贸易订单导入模板.xlsx'
                document.body.appendChild(link)
                link.click()
                document.body.removeChild(link)
                URL.revokeObjectURL(url)
            } catch (error) {
                console.error(error)
                this.$message.error('模板下载失败，请重试')
            }
        },
        import_file_changed: async function(file) {
            const raw_file = file.raw
            if (this.$refs.import_upload) {
                this.$refs.import_upload.clearFiles()
            }
            if (!raw_file || !/\.xlsx$/i.test(raw_file.name)) {
                this.$message.warning('请选择 .xlsx 格式的文件')
                return
            }
            this.import_parsing = true
            this.import_rows = []
            this.import_file_name = raw_file.name
            try {
                this.import_rows = await this.read_import_rows(raw_file)
                if (this.import_rows.length === 0) {
                    throw new Error('文件中没有可导入的数据')
                }
                const invalid_count = this.import_rows.filter(row => row.status === 'invalid').length
                this.$message({
                    type: invalid_count > 0 ? 'warning' : 'success',
                    message: `已读取 ${this.import_rows.length} 行` + (invalid_count > 0 ? `，其中 ${invalid_count} 行数据有误` : '，请确认后批量创建'),
                    duration: 5000
                })
            } catch (error) {
                console.error(error)
                this.import_file_name = ''
                this.$message.error(error.message || '文件解析失败，请使用下载的模板')
            } finally {
                this.import_parsing = false
            }
        },
        read_import_rows: async function(file) {
            const Excel = require('exceljs')
            const workbook = new Excel.Workbook()
            await workbook.xlsx.load(await file.arrayBuffer())
            const worksheet = workbook.getWorksheet(1)
            if (!worksheet) {
                throw new Error('文件中没有工作表')
            }
            const headers = worksheet.getRow(1)
            for (let index = 0; index < import_headers.length; index++) {
                const header = headers.getCell(index + 1).text.replace(/\s/g, '')
                if (header !== import_headers[index]) {
                    throw new Error('表格表头不正确，请使用下载的模板')
                }
            }
            const rows = []
            worksheet.eachRow((row, row_number) => {
                if (row_number === 1) {
                    return
                }
                const values = import_headers.map((header, index) => row.getCell(index + 1).text.trim())
                if (values.every(value => value === '')) {
                    return
                }
                const unit_price_text = values[4]
                const import_row = {
                    row_number,
                    main_vehicle_plate: values[0].toUpperCase().replace(/\s/g, ''),
                    behind_vehicle_plate: values[1].toUpperCase().replace(/\s/g, ''),
                    driver_name: values[2],
                    driver_phone: values[3].replace(/\s/g, ''),
                    unit_price: unit_price_text === '' ? null : Number(unit_price_text),
                    status: 'ready',
                    error: '',
                    order_id: null
                }
                const errors = this.validate_import_row(import_row)
                if (errors.length > 0) {
                    import_row.status = 'invalid'
                    import_row.error = errors.join('；')
                }
                rows.push(import_row)
            })
            return rows
        },
        validate_import_row: function(row) {
            const errors = []
            if (!row.main_vehicle_plate) {
                errors.push('主车牌不能为空')
            } else if (!this.isCarNo(row.main_vehicle_plate)) {
                errors.push('主车牌格式不正确')
            }
            if (!row.behind_vehicle_plate) {
                errors.push('挂车牌不能为空')
            } else if (!this.isCarNo(row.behind_vehicle_plate)) {
                errors.push('挂车牌格式不正确')
            }
            if (!row.driver_name) {
                errors.push('司机姓名不能为空')
            } else if (!/^[\u4e00-\u9fa5·]{2,10}$/.test(row.driver_name)) {
                errors.push('司机姓名格式不正确')
            }
            if (!row.driver_phone) {
                errors.push('司机电话不能为空')
            } else if (!/^1[3-9]\d{9}$/.test(row.driver_phone)) {
                errors.push('司机电话格式不正确')
            }
            if (row.unit_price === null || !Number.isFinite(row.unit_price) || row.unit_price < 0) {
                errors.push('单价必须为不小于0的数字')
            }
            return errors
        },
        create_imported_orders: function() {
            this.$refs.import_form.validate(async valid => {
                if (!valid) {
                    return
                }
                const rows = [...this.import_pending_rows]
                if (rows.length === 0) {
                    this.$message.warning('请先选择包含有效数据的 XLSX 文件')
                    return
                }
                this.importing = true
                let created_count = 0
                try {
                    for (const row of rows) {
                        row.status = 'creating'
                        row.error = ''
                        try {
                            const req = await this.make_create_request({
                                ...this.import_form,
                                main_vehicle_plate: row.main_vehicle_plate,
                                behind_vehicle_plate: row.behind_vehicle_plate,
                                driver_name: row.driver_name,
                                driver_phone: row.driver_phone,
                                unit_price: row.unit_price
                            }, true)
                            const order = await this.$send_req('/trade/trade_order_create', req, true, true)
                            row.status = 'success'
                            row.order_id = order.id
                            created_count++
                        } catch (error) {
                            console.error(error)
                            row.status = 'error'
                            row.error = (error && (error.err_msg || error.message)) || '创建失败'
                        }
                    }
                } finally {
                    this.importing = false
                }
                if (created_count > 0) {
                    this.$refs.order_list.refresh(1)
                    this.refresh_groups()
                }
                const failed_count = rows.length - created_count
                this.$message({
                    type: failed_count > 0 ? 'warning' : 'success',
                    message: `本次成功创建 ${created_count} 条，失败 ${failed_count} 条`,
                    duration: 5000
                })
            })
        },
        make_create_request: async function(form = this.create_form, silent = false) {
            const api_prefix = form.contract_is_buy === false ? 'supplier' : 'customer'
            const [main_vehicle, behind_vehicle, driver] = await Promise.all([
                this.$send_req(`/${api_prefix}/fetch_vehicle`, { plate: form.main_vehicle_plate }, silent, silent),
                this.$send_req(`/${api_prefix}/fetch_vehicle`, { plate: form.behind_vehicle_plate }, silent, silent),
                this.$send_req(`/${api_prefix}/fetch_driver`, {
                    phone: form.driver_phone,
                    name: form.driver_name
                }, silent, silent)
            ])
            return {
                group_id: form.group_id,
                contract_id: form.contract_id,
                main_vehicle_id: main_vehicle.id,
                behind_vehicle_id: behind_vehicle.id,
                driver_id: driver.id,
                unit_price: form.unit_price
            }
        },
        create_order: function() {
            this.$refs.create_form.validate(async valid => {
                if (!valid) {
                    return
                }
                this.creating = true
                try {
                    const req = await this.make_create_request()
                    await this.$send_req('/trade/trade_order_create', req)
                    this.$message.success('贸易订单创建成功')
                    this.show_create_dialog = false
                    this.$refs.order_list.refresh(1)
                    this.refresh_groups()
                } catch (error) {
                    console.error(error)
                } finally {
                    this.creating = false
                }
            })
        },
        submit_link: async function() {
            const link_valid = await new Promise(resolve => {
                this.$refs.link_form.validate(valid => resolve(valid))
            })
            if (!link_valid) {
                return
            }
            this.creating_link = true
            try {
                await this.$send_req('/trade/trade_order_link', {
                    id: this.link_order.id,
                    link_contract_id: this.link_form.contract_id,
                    link_stuff_id: this.link_form.stuff_id,
                    link_plan_time: this.link_form.plan_time,
                    use_for: this.link_form.use_for,
                    drop_address: [
                        ...this.link_form.drop_address,
                        ...(this.link_form.location_detail ? [this.link_form.location_detail] : [])
                    ].join('-'),
                    comment: this.link_form.comment
                })
                this.show_link_dialog = false
                this.$message.success('采购计划关联成功')
                this.refresh_current()
            } catch (error) {
                console.error(error)
            } finally {
                this.creating_link = false
            }
        },
        open_linked_plan: async function(row) {
            try {
                const resp = await this.$send_req('/trade/trade_order_plan', { id: row.id })
                this.focus_plan = resp.plan
                this.show_plan_detail = true
            } catch (error) {
                console.error(error)
            }
        },
        linked_plan_changed: function() {
            this.show_plan_detail = false
            this.focus_plan = null
            this.refresh_current()
        },
        open_finish: function(row) {
            this.finish_form = {
                id: row.id,
                count: 0,
                attachment: '',
                lat: null,
                lon: null
            }
            this.show_finish_dialog = true
            this.$nextTick(() => {
                if (this.$refs.finish_form) {
                    this.$refs.finish_form.clearValidate()
                }
                if (this.$refs.finish_upload) {
                    this.$refs.finish_upload.clearFiles()
                }
            })
        },
        finish_attachment_uploaded: function(response) {
            this.finish_form.attachment = response
            this.$refs.finish_form.validateField('attachment')
        },
        finish_attachment_removed: function() {
            this.finish_form.attachment = ''
            this.$refs.finish_form.validateField('attachment')
        },
        finish_attachment_exceed: function() {
            this.$message.warning('只能上传一张图片，请先删除已上传图片')
        },
        finish_order: function() {
            this.$refs.finish_form.validate(async valid => {
                if (!valid) {
                    return
                }
                this.finishing = true
                try {
                    await this.$send_req('/trade/trade_order_finish', {
                        id: this.finish_form.id,
                        count: this.finish_form.count,
                        attachment: this.finish_form.attachment,
                        lat: this.finish_form.lat,
                        lon: this.finish_form.lon
                    })
                    this.$message.success('贸易订单已完成')
                    this.show_finish_dialog = false
                    this.refresh_current()
                } catch (error) {
                    console.error(error)
                } finally {
                    this.finishing = false
                }
            })
        },
        open_change_price: function(row) {
            this.$refs.price_dialog.open(row)
        },
        price_changed: function() {
            this.refresh_current()
        },
        open_history: async function(row) {
            this.history_order_id = row.id
            this.history_nodes = []
            this.show_history_dialog = true
            this.history_loading = true
            try {
                const resp = await this.$send_req('/trade/trade_order_history', { id: row.id })
                this.history_nodes = resp.history_nodes
            } catch (error) {
                console.error(error)
            } finally {
                this.history_loading = false
            }
        },
        cancel_order: async function(row) {
            try {
                const confirm_message = row.plan_id
                    ? `确定取消贸易订单 #${row.id} 吗？系统将先尝试取消关联采购计划，取消失败时本订单也不会取消。`
                    : `确定取消贸易订单 #${row.id} 吗？`
                await this.$confirm(confirm_message, '取消确认', {
                    confirmButtonText: '确定',
                    cancelButtonText: '返回',
                    type: 'warning'
                })
                await this.$send_req('/trade/trade_order_cancel', { id: row.id })
                this.$message.success('贸易订单已取消')
                this.refresh_current()
            } catch (error) {
                console.log(error)
            }
        }
    }
}
</script>

<style scoped>
.trade-page {
    min-height: calc(100vh - 84px);
}

.trade-main {
    padding: 20px;
}

.trade-section {
    padding: 16px;
    border: 1px solid #ebeef5;
    border-radius: 4px;
    background: #fff;
}

.trade-section + .trade-section {
    margin-top: 20px;
}

.section-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 16px;
}

.section-header h3 {
    margin: 0;
    color: #303133;
}

.trade-toolbar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    margin-bottom: 16px;
}

.profit-positive {
    color: #67c23a;
    font-weight: 600;
}

.profit-negative {
    color: #f56c6c;
    font-weight: 600;
}

.order-detail {
    margin: 10px 30px;
}

.company-cell {
    display: flex;
    align-items: center;
    gap: 8px;
}

.company-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.link-form {
    margin-top: 18px;
}

.secondary-text {
    color: #909399;
}

.import-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    margin-bottom: 16px;
}

.import-summary {
    margin-top: 16px;
    color: #606266;
}

.import-table {
    margin-top: 10px;
}

.import-error {
    color: #f56c6c;
}

.history-content {
    min-height: 120px;
}

.history-title {
    display: flex;
    justify-content: space-between;
    margin-bottom: 8px;
}

.history-location {
    margin-bottom: 8px;
    color: #606266;
}

.history-attachment {
    display: block;
    width: 120px;
    height: 120px;
}

.history-empty {
    padding: 40px 0;
    text-align: center;
}
</style>
