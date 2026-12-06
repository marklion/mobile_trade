<template>
  <el-container class="trade-page">
    <el-header class="trade-toolbar">
      <el-button type="success" icon="el-icon-plus" @click="open_create">新增合同</el-button>
      <el-select v-model="filters.is_buy" placeholder="全部类型" clearable style="width: 130px;">
        <el-option label="采购合同" value="true" />
        <el-option label="销售合同" value="false" />
      </el-select>
      <select-search v-model="filters.stuffId" :permission_array="['trade']" class="filter-select" filterable get_url="/trade/get_stuff" first_item="全部物料" body_key="stuff" item_label="name" item_value="id" />
      <select-search v-model="filters.companyId" :permission_array="['trade']" class="filter-select" filterable get_url="/global/company_get_all" first_item="全部公司" body_key="all_company" item_label="name" item_value="id" />
      <el-button type="primary" icon="el-icon-search" @click="search_contracts">查询</el-button>
      <el-button @click="reset_filters">重置</el-button>
    </el-header>
    <el-main>
      <page-content ref="contract_list" body_key="contracts" req_url="/trade/search_contract" :req_body="query_body" :enable="true">
        <template #default="slotProps">
          <el-table :data="slotProps.content" stripe style="width: 100%;">
            <el-table-column prop="id" label="合同ID" width="90" align="center" />
            <el-table-column prop="stuff.name" label="物料" min-width="140" show-overflow-tooltip />
            <el-table-column prop="company.name" label="交易公司" min-width="180" show-overflow-tooltip />
            <el-table-column label="合同类型" width="110" align="center">
              <template #default="scope">
                <el-tag :type="scope.row.is_buy ? 'warning' : 'success'">
                  {{ scope.row.is_buy ? '采购' : '销售' }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="begin_date" label="开始日期" width="120" align="center" />
            <el-table-column prop="end_date" label="结束日期" width="120" align="center" />
            <el-table-column label="状态" width="100" align="center">
              <template #default="scope">
                <el-tag :type="scope.row.is_enable ? 'success' : 'info'">
                  {{ scope.row.is_enable ? '已启用' : '已停用' }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="180" fixed="right" align="center">
              <template #default="scope">
                <el-button type="primary" size="mini" @click="open_update(scope.row)">修改</el-button>
                <el-button type="danger" size="mini" @click="delete_contract(scope.row)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
        </template>
      </page-content>
    </el-main>
    <el-dialog :title="contract_form.id ? '修改合同' : '新增合同'" :visible.sync="show_dialog" width="560px" :close-on-click-modal="false">
      <el-form :key="form_version" ref="contract_form" :model="contract_form" :rules="rules" label-width="100px">
        <el-form-item label="物料" prop="stuff_id">
          <select-search v-model="contract_form.stuff_id" :permission_array="['trade']" filterable get_url="/trade/get_stuff" body_key="stuff" item_label="name" item_value="id" />
        </el-form-item>
        <el-form-item label="交易公司" prop="company_id">
          <div class="company-create-row">
            <select-search ref="company_select" v-model="contract_form.company_id" :permission_array="['trade']" class="company-select" filterable get_url="/global/company_get_all" body_key="all_company" item_label="name" item_value="id" />
            <el-button type="primary" plain icon="el-icon-plus" :loading="company_creating" @click="create_company">新增公司</el-button>
          </div>
        </el-form-item>
        <el-form-item label="合同类型" prop="is_buy">
          <el-radio-group v-model="contract_form.is_buy">
            <el-radio :label="true">采购合同</el-radio>
            <el-radio :label="false">销售合同</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="有效日期" prop="date_range">
          <el-date-picker v-model="contract_form.date_range" type="daterange" value-format="yyyy-MM-dd" range-separator="至" start-placeholder="开始日期" end-placeholder="结束日期" style="width: 100%;" />
        </el-form-item>
        <el-form-item label="是否启用" prop="is_enable">
          <el-switch v-model="contract_form.is_enable" active-text="启用" inactive-text="停用" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="show_dialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submit_form">确定</el-button>
      </template>
    </el-dialog>
  </el-container>
</template>

<script>
import PageContent from '@/components/PageContent.vue'
import SelectSearch from '@/components/SelectSearch.vue'

const empty_form = () => ({
    id: null,
    stuff_id: '',
    company_id: '',
    is_buy: true,
    date_range: [],
    is_enable: true
})

export default {
    name: 'TradeContract',
    components: {
        'page-content': PageContent,
        'select-search': SelectSearch
    },
    data: function() {
        return {
            filters: {
                is_buy: '',
                stuffId: 0,
                companyId: 0
            },
            show_dialog: false,
            submitting: false,
            company_creating: false,
            form_version: 0,
            contract_form: empty_form(),
            rules: {
                stuff_id: [{ required: true, type: 'number', min: 1, message: '请选择物料', trigger: 'change' }],
                company_id: [{ required: true, type: 'number', min: 1, message: '请选择交易公司', trigger: 'change' }],
                is_buy: [{ required: true, type: 'boolean', message: '请选择合同类型', trigger: 'change' }],
                date_range: [{ required: true, type: 'array', len: 2, message: '请选择合同有效日期', trigger: 'change' }]
            }
        }
    },
    computed: {
        query_body: function() {
            const body = {}
            if (this.filters.is_buy !== '') {
                body.is_buy = this.filters.is_buy === 'true'
            }
            if (this.filters.stuffId) {
                body.stuffId = this.filters.stuffId
            }
            if (this.filters.companyId) {
                body.companyId = this.filters.companyId
            }
            return body
        }
    },
    methods: {
        refresh_current: function() {
            const list = this.$refs.contract_list
            list.refresh(list.cur_page)
        },
        search_contracts: function() {
            this.$nextTick(() => {
                this.$refs.contract_list.refresh(1)
            })
        },
        reset_filters: function() {
            this.filters = {
                is_buy: '',
                stuffId: 0,
                companyId: 0
            }
            this.search_contracts()
        },
        open_create: function() {
            this.contract_form = empty_form()
            this.form_version += 1
            this.show_dialog = true
        },
        open_update: function(row) {
            this.contract_form = {
                id: row.id,
                stuff_id: row.stuff.id,
                company_id: row.company.id,
                is_buy: row.is_buy,
                date_range: [row.begin_date, row.end_date],
                is_enable: row.is_enable
            }
            this.form_version += 1
            this.show_dialog = true
        },
        create_company: async function() {
            const company_select = this.$refs.company_select
            const name = company_select.search_input.trim()
            if (!name) {
                this.$message.warning('请先在公司下拉框中输入公司名称')
                return
            }
            this.company_creating = true
            try {
                const company = await this.$send_req('/trade/add_company', { name })
                this.contract_form.company_id = company.id
                company_select.reload(company.name)
                this.$message.success('公司添加成功并已选中')
            } catch (error) {
                console.error(error)
            } finally {
                this.company_creating = false
            }
        },
        submit_form: function() {
            this.$refs.contract_form.validate(async valid => {
                if (!valid) {
                    return
                }
                this.submitting = true
                const is_update = !!this.contract_form.id
                const req_body = {
                    stuff_id: this.contract_form.stuff_id,
                    company_id: this.contract_form.company_id,
                    is_buy: this.contract_form.is_buy,
                    begin_date: this.contract_form.date_range[0],
                    end_date: this.contract_form.date_range[1],
                    is_enable: this.contract_form.is_enable
                }
                if (is_update) {
                    req_body.id = this.contract_form.id
                }
                try {
                    await this.$send_req(is_update ? '/trade/update_contract' : '/trade/add_contract', req_body)
                    this.$message.success(is_update ? '合同修改成功' : '合同新增成功')
                    this.show_dialog = false
                    if (is_update) {
                        this.refresh_current()
                    } else {
                        this.$refs.contract_list.refresh(1)
                    }
                } catch (error) {
                    console.error(error)
                } finally {
                    this.submitting = false
                }
            })
        },
        delete_contract: async function(row) {
            try {
                await this.$confirm(`确定删除合同 #${row.id} 吗？`, '删除确认', {
                    confirmButtonText: '确定',
                    cancelButtonText: '取消',
                    type: 'warning'
                })
                await this.$send_req('/trade/del_contract', { id: row.id })
                this.$message.success('合同删除成功')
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

.trade-toolbar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 10px;
    height: auto !important;
    padding: 20px 20px 0;
}

.filter-select {
    width: 210px;
}

.company-create-row {
    display: flex;
    gap: 10px;
}

.company-select {
    flex: 1;
    min-width: 0;
}

.company-create-row .el-button {
    flex-shrink: 0;
}
</style>
