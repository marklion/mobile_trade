<template>
  <el-container class="trade-page">
    <el-header class="trade-toolbar">
      <el-button type="success" icon="el-icon-plus" @click="open_create">新增物料</el-button>
      <el-input v-model="search_input" placeholder="输入物料名称搜索" clearable style="width: 300px;" @clear="cancel_search" @keyup.enter.native="do_search">
        <el-button slot="append" icon="el-icon-search" @click="do_search">搜索</el-button>
      </el-input>
    </el-header>
    <el-main>
      <page-content ref="stuff_list" body_key="stuff" req_url="/trade/get_stuff" :search_input="search_input" :search_key="['name']" :enable="true">
        <template #default="slotProps">
          <el-table :data="slotProps.content" stripe style="width: 100%;">
            <el-table-column prop="id" label="ID" width="90" align="center" />
            <el-table-column prop="name" label="物料名称" min-width="180" show-overflow-tooltip />
            <el-table-column prop="expect_load" label="预期装载量" min-width="140" align="right">
              <template #default="scope">
                {{ format_number(scope.row.expect_load) }}
              </template>
            </el-table-column>
            <el-table-column label="操作" width="180" fixed="right" align="center">
              <template #default="scope">
                <el-button type="primary" size="mini" @click="open_update(scope.row)">修改</el-button>
                <el-button type="danger" size="mini" @click="delete_stuff(scope.row)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
        </template>
      </page-content>
    </el-main>
    <el-dialog :title="stuff_form.id ? '修改物料' : '新增物料'" :visible.sync="show_dialog" width="480px" :close-on-click-modal="false" @closed="reset_form">
      <el-form ref="stuff_form" :model="stuff_form" :rules="rules" label-width="110px">
        <el-form-item label="物料名称" prop="name">
          <el-input v-model.trim="stuff_form.name" maxlength="100" placeholder="请输入物料名称" />
        </el-form-item>
        <el-form-item label="预期装载量" prop="expect_load">
          <el-input-number v-model="stuff_form.expect_load" :min="0" :precision="2" :step="1" controls-position="right" style="width: 100%;" />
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

const empty_form = () => ({
    id: null,
    name: '',
    expect_load: 0
})

export default {
    name: 'TradeStuff',
    components: {
        'page-content': PageContent
    },
    data: function() {
        return {
            search_input: '',
            show_dialog: false,
            submitting: false,
            stuff_form: empty_form(),
            rules: {
                name: [{ required: true, message: '请输入物料名称', trigger: 'blur' }],
                expect_load: [{ required: true, type: 'number', min: 0, message: '预期装载量不能小于0', trigger: 'change' }]
            }
        }
    },
    methods: {
        format_number: function(value) {
            return Number(value || 0).toFixed(2)
        },
        refresh_current: function() {
            const list = this.$refs.stuff_list
            if (list.for_search) {
                list.do_search()
            } else {
                list.refresh(list.cur_page)
            }
        },
        do_search: function() {
            if (this.search_input) {
                this.$refs.stuff_list.do_search()
            } else {
                this.$refs.stuff_list.cancel_search(1)
            }
        },
        cancel_search: function() {
            this.search_input = ''
            this.$refs.stuff_list.cancel_search(1)
        },
        open_create: function() {
            this.stuff_form = empty_form()
            this.show_dialog = true
        },
        open_update: function(row) {
            this.stuff_form = {
                id: row.id,
                name: row.name,
                expect_load: Number(row.expect_load || 0)
            }
            this.show_dialog = true
        },
        reset_form: function() {
            this.stuff_form = empty_form()
            if (this.$refs.stuff_form) {
                this.$refs.stuff_form.clearValidate()
            }
        },
        submit_form: function() {
            this.$refs.stuff_form.validate(async valid => {
                if (!valid) {
                    return
                }
                this.submitting = true
                const is_update = !!this.stuff_form.id
                const req_body = {
                    name: this.stuff_form.name,
                    expect_load: this.stuff_form.expect_load
                }
                if (is_update) {
                    req_body.id = this.stuff_form.id
                }
                try {
                    await this.$send_req(is_update ? '/trade/update_stuff' : '/trade/add_stuff', req_body)
                    this.$message.success(is_update ? '物料修改成功' : '物料新增成功')
                    this.show_dialog = false
                    if (is_update) {
                        this.refresh_current()
                    } else {
                        this.$refs.stuff_list.cancel_search(1)
                    }
                } catch (error) {
                    console.error(error)
                } finally {
                    this.submitting = false
                }
            })
        },
        delete_stuff: async function(row) {
            try {
                await this.$confirm(`确定删除物料“${row.name}”吗？`, '删除确认', {
                    confirmButtonText: '确定',
                    cancelButtonText: '取消',
                    type: 'warning'
                })
                await this.$send_req('/trade/delete_stuff', { id: row.id })
                this.$message.success('物料删除成功')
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
    gap: 12px;
    height: auto !important;
    padding: 20px 20px 0;
}
</style>
