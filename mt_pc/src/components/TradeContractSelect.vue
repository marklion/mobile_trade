<template>
  <el-select v-model="selected_id" :placeholder="placeholder" :disabled="disabled" clearable filterable :filter-method="search_item" @change="handle_change">
    <page-content ref="contract_options" body_key="contracts" req_url="/trade/search_contract" :req_body="reqBody" :search_input="search_input" :search_key="['stuff.name', 'company.name']" :enable="true">
      <template #default="slotProps">
        <el-option v-for="item in slotProps.content" :key="item.id" :label="contract_label(item)" :value="item.id" :disabled="onlyEnabled && !item.is_enable">
          <span>{{ contract_label(item) }}</span>
          <el-tag v-if="!item.is_enable" size="mini" type="info" style="float: right;">未启用</el-tag>
        </el-option>
      </template>
    </page-content>
  </el-select>
</template>

<script>
import PageContent from '@/components/PageContent.vue'

export default {
    name: 'TradeContractSelect',
    components: {
        'page-content': PageContent
    },
    props: {
        value: {
            type: [Number, String],
            default: ''
        },
        reqBody: {
            type: Object,
            default: function() {
                return {}
            }
        },
        placeholder: {
            type: String,
            default: '请选择合同'
        },
        onlyEnabled: {
            type: Boolean,
            default: false
        },
        disabled: {
            type: Boolean,
            default: false
        }
    },
    data: function() {
        return {
            selected_id: this.value,
            search_input: '',
            search_timer: null
        }
    },
    watch: {
        value: function(newValue) {
            this.selected_id = newValue
        }
    },
    beforeDestroy: function() {
        if (this.search_timer) {
            clearTimeout(this.search_timer)
        }
    },
    methods: {
        contract_label: function(contract) {
            const direction = contract.is_buy ? '采购' : '销售'
            const stuff_name = contract.stuff ? contract.stuff.name : ''
            const company_name = contract.company ? contract.company.name : ''
            return `#${contract.id} ${stuff_name} / ${company_name}（${direction}）`
        },
        handle_change: function(value) {
            const contract = this.$refs.contract_options.content.find(item => item.id === value) || null
            this.$emit('input', value)
            this.$emit('change', value)
            this.$emit('select', contract)
        },
        search_item: function(input) {
            this.search_input = input
            if (this.search_timer) {
                clearTimeout(this.search_timer)
            }
            this.search_timer = setTimeout(() => {
                if (!this.$refs.contract_options) {
                    return
                }
                if (this.search_input) {
                    this.$refs.contract_options.do_search()
                } else {
                    this.$refs.contract_options.cancel_search(1)
                }
            }, 500)
        }
    }
}
</script>

<style scoped>
.el-select {
    width: 100%;
}
</style>
