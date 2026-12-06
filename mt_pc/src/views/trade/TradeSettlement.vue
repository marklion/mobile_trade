<template>
  <el-container class="trade-page">
    <el-header class="trade-toolbar">
      <select-search v-model="filters.company_id" :permission_array="['trade']" class="filter-select" filterable get_url="/global/company_get_all" first_item="全部公司" body_key="all_company" item_label="name" item_value="id" />
      <el-select v-model="filters.is_buy" placeholder="全部类型" clearable style="width: 130px;">
        <el-option label="采购" value="true" />
        <el-option label="销售" value="false" />
      </el-select>
      <el-button type="primary" icon="el-icon-search" @click="search_settlements">查询</el-button>
      <el-button @click="reset_filters">重置</el-button>
    </el-header>
    <el-main>
      <page-content ref="settlement_list" body_key="settlements" req_url="/trade/settlement_search" :req_body="query_body" :enable="true">
        <template #default="slotProps">
          <el-table :data="slotProps.content" stripe style="width: 100%;" :row-key="settlement_key" @expand-change="expand_changed">
            <el-table-column type="expand">
              <template #default="scope">
                <div class="expanded-content">
                  <div class="contract-balances">
                    <span v-for="contract in scope.row.contracts" :key="contract.id" class="contract-balance">
                      {{ contract.stuff.name }}（合同#{{ contract.id }}）余额（{{ balance_meaning(scope.row.is_buy) }}）：￥{{ format_balance(contract.balance, scope.row.is_buy) }}
                    </span>
                  </div>
                  <page-content v-if="expanded_rows[settlement_key(scope.row)]" :key="settlement_key(scope.row)" body_key="orders" req_url="/trade/settlement_orders" :req_body="settlement_body(scope.row)" :enable="true">
                    <template #default="orderProps">
                      <el-table :data="orderProps.content" size="small" border empty-text="暂无待结算订单">
                        <el-table-column prop="id" label="订单ID" width="90" align="center" />
                        <el-table-column prop="contract.stuff.name" label="物料" min-width="120" />
                        <el-table-column label="主车 / 挂车" min-width="180">
                          <template #default="orderScope">
                            {{ orderScope.row.main_vehicle.plate }} / {{ orderScope.row.behind_vehicle.plate }}
                          </template>
                        </el-table-column>
                        <el-table-column prop="load_date" label="完成时间" width="165" align="center" />
                        <el-table-column label="装载量" width="110" align="right">
                          <template #default="orderScope">{{ format_money(orderScope.row.count) }}</template>
                        </el-table-column>
                        <el-table-column label="单价" width="110" align="right">
                          <template #default="orderScope">￥{{ format_money(orderScope.row.unit_price) }}</template>
                        </el-table-column>
                        <el-table-column label="金额" width="130" align="right">
                          <template #default="orderScope">￥{{ order_amount(orderScope.row) }}</template>
                        </el-table-column>
                        <el-table-column label="操作" width="80" align="center">
                          <template #default="orderScope">
                            <el-button type="text" size="mini" @click="open_change_price(orderScope.row)">调价</el-button>
                          </template>
                        </el-table-column>
                      </el-table>
                    </template>
                  </page-content>
                </div>
              </template>
            </el-table-column>
            <el-table-column prop="company.name" label="往来公司名称" min-width="200" show-overflow-tooltip />
            <el-table-column label="类型" width="100" align="center">
              <template #default="scope">
                <el-tag :type="scope.row.is_buy ? 'warning' : 'success'">{{ scope.row.is_buy ? '采购' : '销售' }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="order_count" label="待结算订单数" width="130" align="center" />
            <el-table-column label="待结算金额" width="150" align="right">
              <template #default="scope">￥{{ format_money(scope.row.order_amount) }}</template>
            </el-table-column>
            <el-table-column label="当前余额" width="180" align="right">
              <template #default="scope">
                <div>￥{{ format_balance(scope.row.balance, scope.row.is_buy) }}</div>
                <div>{{ balance_meaning(scope.row.is_buy) }}</div>
                <div class="expected-amount">￥{{ format_money(scope.row.expected_amount) }}</div>
                <div>{{ expected_amount_meaning(scope.row.is_buy) }}</div>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="310" fixed="right" align="center">
              <template #default="scope">
                <el-button type="primary" size="mini" :disabled="scope.row.order_count === 0" :loading="settling_key === settlement_key(scope.row)" @click="settle(scope.row)">一键结算</el-button>
                <el-button size="mini" @click="open_history(scope.row)">余额历史</el-button>
                <el-button type="success" size="mini" @click="open_charge(scope.row)">{{ scope.row.is_buy ? '预付' : '预收' }}</el-button>
              </template>
            </el-table-column>
          </el-table>
        </template>
      </page-content>
    </el-main>

    <el-dialog :title="charge_title" :visible.sync="show_charge_dialog" width="560px" :close-on-click-modal="false">
      <el-form ref="charge_form" :model="charge_form" :rules="charge_rules" label-width="100px">
        <el-form-item label="往来公司">
          <span>{{ focus_row.company ? focus_row.company.name : '' }}</span>
        </el-form-item>
        <el-form-item label="贸易合同" prop="contract_id">
          <el-select v-model="charge_form.contract_id" placeholder="请选择合同" style="width: 100%;">
            <el-option v-for="contract in focus_row.contracts || []" :key="contract.id" :label="`${contract.stuff.name}（合同#${contract.id}，余额（${balance_meaning(focus_row.is_buy)}）￥${format_balance(contract.balance, focus_row.is_buy)}）`" :value="contract.id" />
          </el-select>
        </el-form-item>
        <el-form-item :label="focus_row.is_buy ? '预付金额' : '预收金额'" prop="amount">
          <el-input-number v-model="charge_form.amount" :min="0.01" :precision="2" :step="100" controls-position="right" style="width: 100%;" />
        </el-form-item>
        <el-form-item label="理由" prop="reason">
          <el-input v-model.trim="charge_form.reason" type="textarea" :rows="3" maxlength="500" show-word-limit placeholder="请输入余额变化理由" />
        </el-form-item>
        <el-alert :title="focus_row.is_buy ? '采购预付将增加对方欠我方的余额' : '销售预收将增加我方欠对方的余额'" type="info" :closable="false" show-icon />
      </el-form>
      <template #footer>
        <el-button @click="show_charge_dialog = false">取消</el-button>
        <el-button type="primary" :loading="charging" @click="submit_charge">确定</el-button>
      </template>
    </el-dialog>

    <el-dialog :title="history_title" :visible.sync="show_history_dialog" width="1050px">
      <page-content v-if="show_history_dialog" :key="history_key" body_key="histories" req_url="/trade/balance_history" :req_body="history_body" :enable="true">
        <template #default="slotProps">
          <el-table :data="slotProps.content" stripe size="small" empty-text="暂无余额历史">
            <el-table-column prop="timestamp" label="时间" width="165" align="center" />
            <el-table-column label="合同" min-width="140" show-overflow-tooltip>
              <template #default="scope">{{ scope.row.contract.stuff.name }}（#{{ scope.row.contract.id }}）</template>
            </el-table-column>
            <el-table-column label="变化前金额" width="130" align="right">
              <template #default="scope">￥{{ format_balance(scope.row.balance_before, focus_row.is_buy) }}</template>
            </el-table-column>
            <el-table-column label="变化量" width="120" align="right">
              <template #default="scope">
                <span :class="display_balance(scope.row.amount, focus_row.is_buy) >= 0 ? 'amount-increase' : 'amount-decrease'">{{ format_delta(scope.row.amount, focus_row.is_buy) }}</span>
              </template>
            </el-table-column>
            <el-table-column label="变化后金额" width="130" align="right">
              <template #default="scope">￥{{ format_balance(scope.row.balance_after, focus_row.is_buy) }}</template>
            </el-table-column>
            <el-table-column prop="operator" label="操作人" width="100" show-overflow-tooltip />
            <el-table-column prop="reason" label="变化理由" min-width="200" show-overflow-tooltip />
          </el-table>
        </template>
      </page-content>
    </el-dialog>

    <trade-order-price-dialog ref="price_dialog" @changed="price_changed" />
  </el-container>
</template>

<script>
import PageContent from '@/components/PageContent.vue'
import SelectSearch from '@/components/SelectSearch.vue'
import TradeOrderPriceDialog from '@/components/TradeOrderPriceDialog.vue'

export default {
    name: 'TradeSettlement',
    components: {
        'page-content': PageContent,
        'select-search': SelectSearch,
        'trade-order-price-dialog': TradeOrderPriceDialog
    },
    data: function() {
        const validate_reason = (rule, value, callback) => {
            if (value && value.trim()) {
                callback()
            } else {
                callback(new Error('请输入理由'))
            }
        }
        return {
            filters: {
                company_id: 0,
                is_buy: ''
            },
            expanded_rows: {},
            settling_key: '',
            focus_row: {},
            show_charge_dialog: false,
            charging: false,
            charge_form: {
                contract_id: '',
                amount: 0.01,
                reason: ''
            },
            charge_rules: {
                contract_id: [{ required: true, type: 'number', min: 1, message: '请选择合同', trigger: 'change' }],
                amount: [{ required: true, type: 'number', min: 0.01, message: '金额必须大于0', trigger: 'change' }],
                reason: [{ required: true, validator: validate_reason, trigger: 'blur' }]
            },
            show_history_dialog: false,
            history_key: ''
        }
    },
    computed: {
        query_body: function() {
            const body = {}
            if (this.filters.company_id) {
                body.company_id = this.filters.company_id
            }
            if (this.filters.is_buy !== '') {
                body.is_buy = this.filters.is_buy === 'true'
            }
            return body
        },
        charge_title: function() {
            return `${this.focus_row.is_buy ? '采购预付' : '销售预收'}登记`
        },
        history_title: function() {
            const company_name = this.focus_row.company ? this.focus_row.company.name : ''
            return `${company_name} - ${this.focus_row.is_buy ? '采购' : '销售'}余额历史（${this.balance_meaning(this.focus_row.is_buy)}）`
        },
        history_body: function() {
            return this.settlement_body(this.focus_row)
        }
    },
    methods: {
        settlement_key: function(row) {
            return row.company ? `${row.company.id}-${row.is_buy}` : ''
        },
        settlement_body: function(row) {
            return {
                company_id: row.company ? row.company.id : 0,
                is_buy: !!row.is_buy
            }
        },
        balance_meaning: function(is_buy) {
            return is_buy ? '对方欠我方' : '我方欠对方'
        },
        expected_amount_meaning: function(is_buy) {
            return is_buy ? '我方还需付对方' : '对方还需付我方'
        },
        display_balance: function(value, is_buy) {
            return Number(value || 0) * (is_buy ? 1 : -1)
        },
        format_money: function(value) {
            return Number(value || 0).toFixed(2)
        },
        format_balance: function(value, is_buy) {
            return this.format_money(this.display_balance(value, is_buy))
        },
        format_delta: function(value, is_buy) {
            const amount = this.display_balance(value, is_buy)
            return `${amount > 0 ? '+' : ''}${this.format_money(amount)}`
        },
        order_amount: function(order) {
            return this.format_money(Number(order.unit_price || 0) * Number(order.count || 0))
        },
        refresh_current: function() {
            const list = this.$refs.settlement_list
            list.refresh(list.cur_page)
        },
        search_settlements: function() {
            this.$nextTick(() => {
                this.expanded_rows = {}
                this.$refs.settlement_list.refresh(1)
            })
        },
        reset_filters: function() {
            this.filters = {
                company_id: 0,
                is_buy: ''
            }
            this.search_settlements()
        },
        expand_changed: function(row, expanded) {
            this.$set(this.expanded_rows, this.settlement_key(row), !!expanded)
        },
        settle: async function(row) {
            const key = this.settlement_key(row)
            try {
                await this.$confirm(`确定结算 ${row.company.name} 的 ${row.order_count} 笔${row.is_buy ? '采购' : '销售'}订单吗？结算金额为￥${this.format_money(row.order_amount)}，${this.balance_meaning(row.is_buy)}的余额将减少。`, '结算确认', {
                    confirmButtonText: '确定结算',
                    cancelButtonText: '取消',
                    type: 'warning'
                })
                this.settling_key = key
                const resp = await this.$send_req('/trade/settle_orders', this.settlement_body(row))
                this.$message.success(`已结算${resp.order_count}笔订单，合计￥${this.format_money(resp.amount)}`)
                this.expanded_rows = {}
                this.refresh_current()
            } catch (error) {
                console.log(error)
            } finally {
                this.settling_key = ''
            }
        },
        open_charge: function(row) {
            this.focus_row = row
            this.charge_form = {
                contract_id: row.contracts.length === 1 ? row.contracts[0].id : '',
                amount: 0.01,
                reason: ''
            }
            this.show_charge_dialog = true
            this.$nextTick(() => {
                if (this.$refs.charge_form) {
                    this.$refs.charge_form.clearValidate()
                }
            })
        },
        submit_charge: function() {
            this.$refs.charge_form.validate(async valid => {
                if (!valid) {
                    return
                }
                this.charging = true
                try {
                    await this.$send_req('/trade/charge_balance', {
                        contract_id: this.charge_form.contract_id,
                        amount: this.charge_form.amount,
                        reason: this.charge_form.reason
                    })
                    this.$message.success(`${this.focus_row.is_buy ? '预付' : '预收'}登记成功`)
                    this.show_charge_dialog = false
                    this.refresh_current()
                } catch (error) {
                    console.error(error)
                } finally {
                    this.charging = false
                }
            })
        },
        open_change_price: function(row) {
            this.$refs.price_dialog.open(row)
        },
        price_changed: function(change) {
            if (change.order) {
                change.order.unit_price = change.unit_price
            }
            this.refresh_current()
        },
        open_history: function(row) {
            this.focus_row = row
            this.history_key = this.settlement_key(row)
            this.show_history_dialog = true
        }
    }
}
</script>

<style scoped>
.trade-page {
    min-height: calc(100vh - 84px);
}

.trade-toolbar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    height: auto !important;
    padding: 20px 20px 0;
}

.filter-select {
    width: 240px;
}

.expanded-content {
    padding: 10px 30px;
}

.contract-balances {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 24px;
    margin-bottom: 12px;
    color: #606266;
}

.contract-balance {
    line-height: 24px;
}

.expected-amount {
    margin-top: 8px;
    padding-top: 8px;
    border-top: 1px solid #ebeef5;
}

.amount-increase {
    color: #67c23a;
}

.amount-decrease {
    color: #f56c6c;
}
</style>
