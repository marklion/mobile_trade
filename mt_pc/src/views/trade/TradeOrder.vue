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
          <el-button type="success" icon="el-icon-plus" @click="open_create">创建订单</el-button>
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
              <el-table-column prop="contract.company.name" label="交易公司" min-width="160" show-overflow-tooltip />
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
                  <el-button v-if="scope.row.running" type="success" size="mini" @click="open_finish(scope.row)">完成</el-button>
                  <el-button v-if="scope.row.running" type="danger" size="mini" @click="cancel_order(scope.row)">取消</el-button>
                  <el-button v-if="!scope.row.is_settled" type="text" size="mini" @click="open_change_price(scope.row)">调价</el-button>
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
import moment from 'moment'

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

export default {
    name: 'TradeOrder',
    components: {
        'page-content': PageContent,
        'trade-contract-select': TradeContractSelect,
        'trade-order-group-select': TradeOrderGroupSelect,
        'trade-order-price-dialog': TradeOrderPriceDialog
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
            finishing: false,
            create_form_version: 0,
            create_form: empty_create_form(),
            selected_vehicle: null,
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
        vehicle_fetch_url: function() {
            return `/${this.vehicle_api_prefix}/fetch_vehicle`
        },
        driver_fetch_url: function() {
            return `/${this.vehicle_api_prefix}/fetch_driver`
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
        create_order: function() {
            this.$refs.create_form.validate(async valid => {
                if (!valid) {
                    return
                }
                this.creating = true
                try {
                    const [main_vehicle, behind_vehicle, driver] = await Promise.all([
                        this.$send_req(this.vehicle_fetch_url, { plate: this.create_form.main_vehicle_plate }),
                        this.$send_req(this.vehicle_fetch_url, { plate: this.create_form.behind_vehicle_plate }),
                        this.$send_req(this.driver_fetch_url, {
                            phone: this.create_form.driver_phone,
                            name: this.create_form.driver_name
                        })
                    ])
                    await this.$send_req('/trade/trade_order_create', {
                        group_id: this.create_form.group_id,
                        contract_id: this.create_form.contract_id,
                        main_vehicle_id: main_vehicle.id,
                        behind_vehicle_id: behind_vehicle.id,
                        driver_id: driver.id,
                        unit_price: this.create_form.unit_price
                    })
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
                await this.$confirm(`确定取消贸易订单 #${row.id} 吗？`, '取消确认', {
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

.secondary-text {
    color: #909399;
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
