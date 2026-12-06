<template>
  <el-dialog title="贸易订单调价" :visible.sync="show_dialog" width="520px" :close-on-click-modal="false" @closed="reset_form">
    <el-form ref="price_form" :model="price_form" :rules="price_rules" label-width="100px">
      <el-form-item label="订单ID">
        <span>#{{ price_form.id }}</span>
      </el-form-item>
      <el-form-item label="原单价">
        <span>￥{{ format_money(price_form.old_unit_price) }}</span>
      </el-form-item>
      <el-form-item label="新单价" prop="unit_price">
        <el-input-number v-model="price_form.unit_price" :min="0" :precision="2" :step="1" controls-position="right" style="width: 100%;" />
      </el-form-item>
      <el-form-item label="调价原因" prop="comment">
        <el-input v-model.trim="price_form.comment" type="textarea" :rows="3" maxlength="100" show-word-limit placeholder="请输入调价原因" />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="show_dialog = false">取消</el-button>
      <el-button type="primary" :loading="changing" @click="change_price">确定调价</el-button>
    </template>
  </el-dialog>
</template>

<script>
export default {
    name: 'TradeOrderPriceDialog',
    data: function() {
        return {
            show_dialog: false,
            changing: false,
            price_order: null,
            price_form: {
                id: null,
                old_unit_price: 0,
                unit_price: 0,
                comment: ''
            },
            price_rules: {
                unit_price: [{ required: true, type: 'number', min: 0, message: '单价不能小于0', trigger: 'change' }],
                comment: [{ required: true, message: '请输入调价原因', trigger: 'blur' }]
            }
        }
    },
    methods: {
        format_money: function(value) {
            return Number(value || 0).toFixed(2)
        },
        open: function(order) {
            this.price_order = order
            this.price_form = {
                id: order.id,
                old_unit_price: Number(order.unit_price || 0),
                unit_price: Number(order.unit_price || 0),
                comment: ''
            }
            this.show_dialog = true
            this.$nextTick(() => {
                if (this.$refs.price_form) {
                    this.$refs.price_form.clearValidate()
                }
            })
        },
        reset_form: function() {
            this.price_order = null
            if (this.$refs.price_form) {
                this.$refs.price_form.resetFields()
            }
        },
        change_price: function() {
            this.$refs.price_form.validate(async valid => {
                if (!valid) {
                    return
                }
                this.changing = true
                try {
                    await this.$send_req('/trade/trade_order_change_price', {
                        id: this.price_form.id,
                        unit_price: this.price_form.unit_price,
                        comment: this.price_form.comment
                    })
                    this.$message.success('贸易订单调价成功')
                    this.show_dialog = false
                    this.$emit('changed', {
                        order: this.price_order,
                        unit_price: this.price_form.unit_price
                    })
                } catch (error) {
                    console.error(error)
                } finally {
                    this.changing = false
                }
            })
        }
    }
}
</script>
